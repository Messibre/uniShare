import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ default: {} }));

import { ownerShare, paymentView } from "@/components/rentals/payment-view";
import { receiptOf } from "@/components/rentals/receipt";
import { refundOf } from "@/components/rentals/turn";
import type { Payment, Rental } from "@/lib/hooks/useRentals";
import { percentOf } from "@/lib/money";
import { COMMISSION_BASIS_POINTS } from "@/lib/settlement/settle";

const paid: Payment = {
  id: "p1",
  amount: 450,
  rentAmount: 400,
  depositAmount: 50,
  status: "SUCCESS",
  type: "RENTAL_FEE",
  txRef: "ush_0123456789abcdef0123456789abc123",
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:05:00.000Z",
  metadata: null,
};
const rental: Rental = {
  id: "r1",
  itemId: "i1",
  renterId: "renter_1",
  ownerId: "owner_1",
  startDate: "2026-12-10T00:00:00.000Z",
  endDate: "2026-12-12T00:00:00.000Z",
  totalPrice: 450,
  status: "CONFIRMED",
  createdAt: "2026-12-01T08:00:00.000Z",
  updatedAt: "2026-12-01T09:05:00.000Z",
  item: { id: "i1", name: "Camera", category: "Electronics", pricePerDay: 200, deposit: 50 },
  payments: [paid],
};
const lines = (parts: ReturnType<typeof receiptOf>) =>
  Object.fromEntries(parts.flatMap((p) => p.lines.map((l) => [l.label, l.amount])));

describe("the money receipt", () => {
  it("takes the commission the ledger takes", () => {
    const commission = percentOf(400, COMMISSION_BASIS_POINTS);
    expect(ownerShare(400)).toEqual({ commission, earns: 400 - commission });
    expect(ownerShare(400)).toEqual({ commission: 40, earns: 360 });
  });

  it("adds rent and deposit up to what was paid", () => {
    expect(lines(receiptOf(rental, { viewer: "RENTER", stage: "BOOKED" }))).toMatchObject({
      "Rent, 2 days at 200 ETB": 400,
      Deposit: 50,
      Total: 450,
      "Paid through Chapa": 450,
    });
  });

  it("never leaves a cancelled paid rental at just paid", () => {
    const cancelled = { ...rental, status: "CANCELLED" as const };
    const view = { viewer: "RENTER", stage: "CANCELLED" } as const;
    expect(lines(receiptOf(cancelled, view))).toMatchObject({ "Refund owed to you": -450 });
    const sent = {
      id: "f1",
      amount: 450,
      reason: "CANCELLED" as const,
      status: "SENT" as const,
      sentAt: "2026-12-03T09:00:00.000Z",
      createdAt: "2026-12-02T09:00:00.000Z",
    };
    expect(lines(receiptOf({ ...cancelled, refunds: [sent] }, view))).toMatchObject({
      "Refund sent to you": -450,
    });
  });

  describe("with a second payment that booked nothing", () => {
    const stray: Payment = { ...paid, id: "p0", status: "NEEDS_REFUND", txRef: "ush_stray0" };
    const refund = (reason: "LATE_PAYMENT" | "CANCELLED", status: "OWED" | "SENT") => ({
      amount: 450,
      reason,
      status,
      sentAt: null,
    });

    it("never calls a live booking refunded", () => {
      const live = { ...rental, payments: [paid, stray], refunds: [refund("LATE_PAYMENT", "SENT")] };
      expect(refundOf(live)).toBeNull();
      expect(lines(receiptOf(live, { viewer: "RENTER", stage: "BOOKED" }))).toMatchObject({
        "Paid through Chapa": 450,
        "Extra payment, not used": 450,
        "Refund sent to you": -450,
      });
    });

    it("still says what is owed after the extra one was sent back", () => {
      const cancelled = {
        ...rental,
        status: "CANCELLED" as const,
        payments: [paid, stray],
        refunds: [refund("LATE_PAYMENT", "SENT"), refund("CANCELLED", "OWED")],
      };
      expect(refundOf(cancelled)).toEqual({ amount: 450, sent: false });
      expect(lines(receiptOf(cancelled, { viewer: "RENTER", stage: "CANCELLED" }))).toMatchObject({
        "Refund sent to you": -450,
        "Refund owed to you": -450,
      });
    });

    it("lets the renter pay again while the days are held", () => {
      const held = {
        ...rental,
        status: "AWAITING_PAYMENT" as const,
        holdExpiresAt: "2099-01-01T00:00:00.000Z",
        payments: [stray],
      };
      expect(paymentView(held).state).toBe("not_paid");
    });
  });

  it("shows only the owner what they earn", () => {
    const owner = lines(receiptOf(rental, { viewer: "OWNER", stage: "BOOKED" }));
    expect(owner).toMatchObject({ "UniShare's 10%": -40, "You earn": 360 });
    for (const viewer of ["RENTER", "PLATFORM", "ADMIN"] as const) {
      expect(lines(receiptOf(rental, { viewer, stage: "BOOKED" }))).not.toHaveProperty("You earn");
    }
    expect(
      lines(receiptOf({ ...rental, status: "CANCELLED" }, { viewer: "OWNER", stage: "CANCELLED" })),
    ).not.toHaveProperty("You earn");
  });

  it("shows only the total when the price changed after the request", () => {
    const changed = { ...rental, payments: [], item: { ...rental.item!, pricePerDay: 999 } };
    const [price] = receiptOf(changed, { viewer: "RENTER", stage: "REQUESTED" });
    expect(price.lines.map((l) => l.label)).toEqual(["Total"]);
    expect(price.note).toMatch(/changed the price/);
  });
});
