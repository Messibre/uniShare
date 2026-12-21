import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("../rentals/fake-instance");
  return { default: fake.db };
});

import { fake } from "../rentals/fake-instance";
import { balancesOf, ledgerKey } from "@/lib/ledger";
import { changeRentalStatus } from "@/lib/rentals/actions";
import { resolveDispute } from "@/lib/rentals/disputes";
import { settleCancellation } from "@/lib/settlement/settle";
import { makeRequest } from "@/tests/test/helpers";

const renter = { id: "renter_a", role: "STUDENT" };
const owner = { id: "owner_1", role: "STUDENT" };

function seed(status = "CONFIRMED", { ledger = true } = {}) {
  fake.state.items.push({ id: "item_1", status: "RENTED", listingStatus: "PUBLISHED", ownerType: "USER", deposit: 500 });
  fake.state.rentals.push({
    id: "r1",
    itemId: "item_1",
    renterId: "renter_a",
    ownerId: "owner_1",
    status,
    startDate: new Date("2027-01-10T00:00:00Z"),
    endDate: new Date("2027-01-12T00:00:00Z"),
    createdAt: new Date("2026-12-18T00:00:00Z"),
    holdExpiresAt: null,
    returnedAt: null,
    deletedAt: null,
  });
  fake.state.payments.push({
    id: "pay_1",
    rentalId: "r1",
    EndUserId: "renter_a",
    status: "SUCCESS",
    amount: 700,
    rentAmount: 200,
    depositAmount: 500,
    createdAt: new Date("2026-12-18T01:00:00Z"),
  });
  if (!ledger) return;
  for (const [type, amount] of [["RENT_RECEIVED", 200], ["DEPOSIT_RECEIVED", 500]] as const) {
    fake.state.ledger.push({
      rentalId: "r1",
      paymentId: "pay_1",
      type,
      amount,
      party: "BORROWER",
      partyUserId: "renter_a",
      idempotencyKey: ledgerKey("pay_1", type),
    });
  }
}

const balances = () => balancesOf(fake.state.ledger as any);

beforeEach(() => fake.reset());

describe("a paid rental cancelled before the handover (C1, C6)", () => {
  it("owes the renter the rent and the deposit back, with no commission", async () => {
    seed();
    const result = await changeRentalStatus({ rentalId: "r1", user: renter, to: "CANCELLED" });
    expect(result.ok).toBe(true);

    expect(balances()).toEqual({
      rentHeld: 0,
      depositHeld: 0,
      owedToBorrower: 700,
      owedToLender: 0,
      platformCost: 0,
      platformRevenue: 0,
    });
    expect(fake.state.ledger.some((e) => e.type === "COMMISSION" || e.type === "LENDER_EARNING")).toBe(false);
    expect(fake.state.refunds).toEqual([
      expect.objectContaining({ rentalId: "r1", paymentId: "pay_1", amount: 700, reason: "CANCELLED", status: "OWED" }),
    ]);
  });

  it("refunds the same way when the owner cancels", async () => {
    seed();
    await changeRentalStatus({ rentalId: "r1", user: owner, to: "CANCELLED" });
    expect(fake.state.refunds).toHaveLength(1);
    expect(balances().owedToBorrower).toBe(700);
  });

  it("refunds when an admin cancels a disputed handover", async () => {
    seed("DISPUTED");
    fake.state.disputes.push({ id: "d1", rentalId: "r1", kind: "NO_SHOW", status: "OPEN", openedById: "owner_1", notes: "x" });
    const result = await resolveDispute({
      disputeId: "d1",
      admin: { id: "admin_9" },
      resolution: "CANCELLED",
      reason: "Nobody came",
      req: makeRequest("/api/v1/admin/disputes/d1", { method: "PATCH" }),
    });
    expect(result).toEqual({ ok: true });
    expect(fake.state.refunds).toEqual([expect.objectContaining({ amount: 700, reason: "CANCELLED" })]);
    expect(balances()).toMatchObject({ rentHeld: 0, depositHeld: 0, owedToBorrower: 700 });
  });

  it("owes the whole payment even when its parts were never recorded", async () => {
    seed("CONFIRMED", { ledger: false });
    await changeRentalStatus({ rentalId: "r1", user: renter, to: "CANCELLED" });
    expect(balances().owedToBorrower).toBe(700);
    expect(fake.state.refunds[0].amount).toBe(700);
  });

  it("settles once", async () => {
    seed("CANCELLED");
    await fake.db.$transaction((tx: any) => settleCancellation(tx, "r1"));
    const after = fake.state.ledger.length;
    expect(await fake.db.$transaction((tx: any) => settleCancellation(tx, "r1"))).toBe(false);
    expect(fake.state.ledger).toHaveLength(after);
    expect(fake.state.refunds).toHaveLength(1);
  });

  it("owes nothing for a hold cancelled before it was paid", async () => {
    seed("AWAITING_PAYMENT", { ledger: false });
    fake.state.payments.length = 0;
    fake.state.rentals[0].holdExpiresAt = new Date(Date.now() + 3600_000);
    await changeRentalStatus({ rentalId: "r1", user: owner, to: "CANCELLED" });
    expect(fake.state.rentals[0].status).toBe("CANCELLED");
    expect(fake.state.ledger).toEqual([]);
    expect(fake.state.refunds).toEqual([]);
  });
});
