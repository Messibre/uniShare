import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("../rentals/fake-instance");
  return { default: fake.db };
});

import { fake } from "../rentals/fake-instance";
import { balancesOf } from "@/lib/ledger";
import { buildPayoutBatch, markPayoutSent, weekStart } from "@/lib/settlement/payouts";
import { makeRequest } from "@/tests/test/helpers";

const NOW = new Date("2026-12-24T09:00:00Z"); // a Thursday
const admin = { id: "admin_9" };
const req = () => makeRequest("/api/v1/admin/money/payouts", { method: "POST" });
const build = () => buildPayoutBatch({ admin, req: req(), now: NOW });

let key = 0;
function owe(rentalId: string, lenderId: string, type: "LENDER_EARNING" | "DEPOSIT_TO_LENDER", amount: number) {
  fake.state.ledger.push({
    rentalId,
    paymentId: null,
    type,
    amount,
    party: "LENDER",
    partyUserId: lenderId,
    idempotencyKey: `k${++key}`,
  });
}
function account(userId: string) {
  fake.state.payoutAccounts.push({ userId, method: "TELEBIRR", accountName: "A", accountNumber: "+251911234567", bankName: null });
}
const owedTo = (lenderId: string) =>
  balancesOf(fake.state.ledger.filter((e) => e.partyUserId === lenderId) as any).owedToLender;

beforeEach(() => {
  fake.reset();
  owe("r1", "owner_1", "LENDER_EARNING", 180);
  owe("r1", "owner_1", "DEPOSIT_TO_LENDER", 50);
  owe("r2", "owner_1", "LENDER_EARNING", 90);
  owe("r3", "owner_2", "LENDER_EARNING", 45);
  account("owner_1");
});

describe("the weekly payout batch (F6)", () => {
  it("sums each lender's unpaid earnings and deposit shares into one payout", async () => {
    const result = await build();
    expect(result).toMatchObject({ ok: true, created: 1, blocked: [{ lenderId: "owner_2", amount: 45 }] });
    expect(fake.state.payouts).toEqual([
      expect.objectContaining({ lenderId: "owner_1", amount: 320, status: "OWED", periodStart: new Date("2026-12-21T00:00:00Z") }),
    ]);
    expect(fake.state.payoutLines).toEqual([
      expect.objectContaining({ rentalId: "r1", amount: 230 }),
      expect.objectContaining({ rentalId: "r2", amount: 90 }),
    ]);
    expect(fake.state.audit).toEqual([
      expect.objectContaining({ adminId: "admin_9", action: "PAYOUT_BATCH", targetType: "PAYOUT" }),
    ]);
  });

  it("never puts the same rental in two payouts", async () => {
    await build();
    expect(await build()).toMatchObject({ ok: true, created: 0 });
    expect(fake.state.payouts).toHaveLength(1);

    account("owner_2");
    expect(await build()).toMatchObject({ ok: true, created: 1, blocked: [] });
    expect(fake.state.payouts.map((p) => [p.lenderId, p.amount])).toEqual([
      ["owner_1", 320],
      ["owner_2", 45],
    ]);
  });

  it("builds once when two admins build at the same time", async () => {
    const results = await Promise.all([build(), build()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ status: 409 });
    expect(fake.state.payouts).toHaveLength(1);
    expect(fake.state.payoutLines).toHaveLength(2);
  });

  it("starts the week on Monday, UTC", () => {
    expect(weekStart(new Date("2026-12-21T00:00:00Z"))).toEqual(new Date("2026-12-21T00:00:00Z"));
    expect(weekStart(new Date("2026-12-27T23:59:00Z"))).toEqual(new Date("2026-12-21T00:00:00Z"));
  });
});

describe("marking a payout sent (F5)", () => {
  it("records PAYOUT_SENT for each rental in it, with who, when and the reference", async () => {
    await build();
    const id = fake.state.payouts[0].id;
    const result = await markPayoutSent({ payoutId: id, admin, reference: " TB-7781 ", req: req(), now: NOW });
    expect(result).toEqual({ ok: true });
    expect(fake.state.payouts[0]).toMatchObject({ status: "SENT", reference: "TB-7781", sentById: "admin_9", sentAt: NOW });
    expect(fake.state.ledger.filter((e) => e.type === "PAYOUT_SENT")).toEqual([
      expect.objectContaining({ rentalId: "r1", amount: 230, partyUserId: "owner_1", idempotencyKey: "PAYOUT_SENT:r1", createdBy: "admin_9" }),
      expect.objectContaining({ rentalId: "r2", amount: 90, partyUserId: "owner_1", idempotencyKey: "PAYOUT_SENT:r2" }),
    ]);
    expect(owedTo("owner_1")).toBe(0);
    expect(fake.state.audit.at(-1)).toMatchObject({ action: "PAYOUT_SEND", targetId: id });
  });

  it("marks it once, and needs a reference", async () => {
    await build();
    const id = fake.state.payouts[0].id;
    expect(await markPayoutSent({ payoutId: id, admin, reference: "  ", req: req(), now: NOW })).toMatchObject({ ok: false, status: 400 });
    expect(await markPayoutSent({ payoutId: id, admin, reference: "TB-1", req: req(), now: NOW })).toEqual({ ok: true });
    expect(await markPayoutSent({ payoutId: id, admin, reference: "TB-2", req: req(), now: NOW })).toMatchObject({ ok: false, status: 409 });
    expect(fake.state.payouts[0].reference).toBe("TB-1");
    expect(fake.state.ledger.filter((e) => e.type === "PAYOUT_SENT")).toHaveLength(2);
    expect(await markPayoutSent({ payoutId: "nope", admin, reference: "x", req: req(), now: NOW })).toMatchObject({ status: 404 });
  });
});
