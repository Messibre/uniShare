import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("../rentals/fake-instance");
  return { default: fake.db };
});
vi.mock("@/lib/email", () => ({ sendRefundSentEmail: vi.fn() }));

import { fake } from "../rentals/fake-instance";
import { balancesOf } from "@/lib/ledger";
import { sendRefundSentEmail } from "@/lib/email";
import { buildPayoutBatch, markPayoutSent, markRefundSent, weekStart } from "@/lib/settlement/send";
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

describe("marking a refund sent (F5)", () => {
  function refund(reason: string, owedInLedger: boolean) {
    vi.mocked(sendRefundSentEmail).mockReset();
    fake.state.users.push({ id: "renter_a", email: "rahel@aau.edu.et", fullName: "Rahel" });
    fake.state.items.push({ id: "item_1", name: "Camera" });
    fake.state.rentals.push({ id: "r9", itemId: "item_1", renterId: "renter_a", ownerId: "owner_1", status: "CANCELLED" });
    fake.state.refunds.push({ id: "rf1", rentalId: "r9", paymentId: "pay_9", amount: 700, reason, status: "OWED" });
    if (owedInLedger) {
      fake.state.ledger.push({
        rentalId: "r9",
        paymentId: "pay_9",
        type: "REFUND_OWED",
        amount: 700,
        party: "BORROWER",
        partyUserId: "renter_a",
        idempotencyKey: "REFUND_OWED:pay_9",
      });
    }
  }
  const owedToRenter = () =>
    balancesOf(fake.state.ledger.filter((e) => e.rentalId === "r9") as any).owedToBorrower;
  const send = (reference = "TB-55") => markRefundSent({ refundId: "rf1", admin, reference, req: req(), now: NOW });

  it("records REFUND_SENT with who, when and the reference", async () => {
    refund("LATE_PAYMENT", true);
    expect(await send()).toMatchObject({ ok: true });
    expect(fake.state.refunds[0]).toMatchObject({ status: "SENT", reference: "TB-55", sentById: "admin_9", sentAt: NOW });
    expect(fake.state.ledger.at(-1)).toMatchObject({
      type: "REFUND_SENT",
      amount: 700,
      paymentId: "pay_9",
      partyUserId: "renter_a",
      idempotencyKey: "REFUND_SENT:pay_9",
      createdBy: "admin_9",
    });
    expect(owedToRenter()).toBe(0);
    expect(fake.state.audit.at(-1)).toMatchObject({ action: "REFUND_SEND", targetType: "REFUND", targetId: "rf1" });
  });

  it("books what a mismatched payment was owed when the refund is sent", async () => {
    refund("AMOUNT_MISMATCH", false);
    await send();
    expect(fake.state.ledger.filter((e) => e.rentalId === "r9").map((e) => e.type)).toEqual(["REFUND_OWED", "REFUND_SENT"]);
    expect(owedToRenter()).toBe(0);
  });

  it("emails the renter the amount and the reference (N1)", async () => {
    refund("CANCELLED", true);
    await send();
    expect(sendRefundSentEmail).toHaveBeenCalledWith({
      email: "rahel@aau.edu.et",
      fullName: "Rahel",
      rentalId: "r9",
      itemName: "Camera",
      amount: 700,
      reference: "TB-55",
    });
  });

  it("keeps the refund sent when the email fails", async () => {
    refund("CANCELLED", true);
    vi.mocked(sendRefundSentEmail).mockRejectedValue(new Error("Resend down"));
    expect(await send()).toEqual({ ok: true });
    expect(fake.state.refunds[0].status).toBe("SENT");
  });

  it("marks it once, and needs a reference", async () => {
    refund("LATE_PAYMENT", true);
    expect(await send(" ")).toMatchObject({ ok: false, status: 400 });
    expect(await send()).toMatchObject({ ok: true });
    expect(await send("again")).toMatchObject({ ok: false, status: 409 });
    expect(fake.state.ledger.filter((e) => e.type === "REFUND_SENT")).toHaveLength(1);
    expect(await markRefundSent({ refundId: "nope", admin, reference: "x", req: req() })).toMatchObject({ status: 404 });
  });
});
