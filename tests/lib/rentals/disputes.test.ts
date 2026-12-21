import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("./fake-instance");
  return { default: fake.db };
});

import { fake } from "./fake-instance";
import { resolveDispute } from "@/lib/rentals/disputes";
import { makeRequest } from "@/tests/test/helpers";

const NOW = new Date("2026-12-24T09:00:00Z");
const admin = { id: "admin_9", role: "ADMIN" };
const req = () => makeRequest("/api/v1/admin/disputes/d1", { method: "POST" });

function seed(kind: string, rental: Record<string, any> = {}) {
  fake.state.rentals.push({
    id: "r1",
    itemId: "item_1",
    renterId: "renter_a",
    ownerId: "owner_1",
    status: "DISPUTED",
    startDate: new Date("2026-12-20T00:00:00Z"),
    endDate: new Date("2026-12-22T00:00:00Z"),
    createdAt: new Date("2026-12-18T00:00:00Z"),
    handoverAt: new Date("2026-12-20T09:00:00Z"),
    returnedAt: new Date("2026-12-22T09:00:00Z"),
    deletedAt: null,
    payments: [],
    ...rental,
  });
  fake.state.disputes.push({
    id: "d1",
    rentalId: "r1",
    kind,
    status: "OPEN",
    openedById: "owner_1",
    notes: "Strap torn",
  });
}

const resolve = (input: Record<string, any>) =>
  resolveDispute({ disputeId: "d1", admin, reason: "Photos show the tear", req: req(), now: NOW, ...input } as any);
const rental = () => fake.state.rentals[0];
const dispute = () => fake.state.disputes[0];

beforeEach(() => {
  fake.reset();
  fake.state.items.push({ id: "item_1", status: "RENTED", ownerType: "USER", deposit: 500 });
});

describe("resolving a dispute", () => {
  it("decides a full refund: the rental completes and settles, the decision is audited", async () => {
    seed("RETURN_CONDITION");
    fake.state.ledger.push(
      { rentalId: "r1", paymentId: "pay_1", type: "RENT_RECEIVED", amount: 200, party: "BORROWER", partyUserId: "renter_a", idempotencyKey: "RENT_RECEIVED:pay_1" },
      { rentalId: "r1", paymentId: "pay_1", type: "DEPOSIT_RECEIVED", amount: 500, party: "BORROWER", partyUserId: "renter_a", idempotencyKey: "DEPOSIT_RECEIVED:pay_1" },
    );
    expect(await resolve({ resolution: "FULL_REFUND" })).toEqual({ ok: true });
    expect(rental()).toMatchObject({ status: "COMPLETED", depositOutcome: "FULL_REFUND", depositToLender: 0 });
    expect(fake.state.refunds).toEqual([expect.objectContaining({ paymentId: "pay_1", amount: 500, reason: "DEPOSIT" })]);
    expect(dispute()).toMatchObject({
      status: "RESOLVED",
      resolution: "FULL_REFUND",
      depositToLender: 0,
      reason: "Photos show the tear",
      resolvedById: "admin_9",
      resolvedAt: NOW,
    });
    expect(fake.state.audit).toEqual([
      expect.objectContaining({
        adminId: "admin_9",
        action: "DISPUTE_RESOLVE",
        targetType: "RENTAL",
        targetId: "r1",
      }),
    ]);
    expect(fake.state.logs.slice(-2)).toMatchObject([
      { oldStatus: "DISPUTED", newStatus: "RETURN_PENDING", actorId: "admin_9" },
      { oldStatus: "RETURN_PENDING", newStatus: "COMPLETED", actorId: null },
    ]);
  });

  it("gives part of the deposit to the lender, never all of it or more", async () => {
    seed("RETURN_CONDITION");
    for (const amount of [0, 500, 600, -1, 12.345]) {
      expect(await resolve({ resolution: "PARTIAL_REFUND", depositToLender: amount })).toMatchObject({
        ok: false,
        status: 400,
      });
    }
    expect(rental().status).toBe("DISPUTED");
    expect(await resolve({ resolution: "PARTIAL_REFUND", depositToLender: 150.5 })).toEqual({ ok: true });
    expect(rental()).toMatchObject({ depositOutcome: "PARTIAL_REFUND", depositToLender: 150.5 });
  });

  it("gives a missing item's deposit to the lender (H6)", async () => {
    seed("MISSING_ITEM", { returnedAt: null });
    expect(await resolve({ resolution: "NO_REFUND" })).toEqual({ ok: true });
    expect(rental()).toMatchObject({ status: "COMPLETED", depositOutcome: "NO_REFUND", depositToLender: 500 });
    expect(dispute().depositToLender).toBe(500);
  });

  it("reads the deposit from the successful payment when it records one", async () => {
    seed("MISSING_ITEM", {
      payments: [
        { type: "RENTAL_FEE", status: "NEEDS_REFUND", amount: 900, rentAmount: 400, depositAmount: 500 },
        { type: "RENTAL_FEE", status: "SUCCESS", amount: 700, rentAmount: 400, depositAmount: 300 },
      ],
    });
    await resolve({ resolution: "NO_REFUND" });
    expect(rental().depositToLender).toBe(300);
  });

  it("continues the rental when the handover happened, or cancels it", async () => {
    seed("HANDOVER");
    expect(await resolve({ resolution: "HANDED_OVER" })).toEqual({ ok: true });
    expect(rental().status).toBe("ACTIVE");
    expect(rental().depositOutcome).toBeUndefined();

    fake.reset();
    fake.state.items.push({ id: "item_1", status: "RENTED", ownerType: "USER", deposit: 500 });
    seed("NO_SHOW", { handoverAt: null, returnedAt: null });
    expect(await resolve({ resolution: "CANCELLED" })).toEqual({ ok: true });
    expect(rental().status).toBe("CANCELLED");
  });

  it("starts the rental from the decision when a no-show turns out to be a handover", async () => {
    seed("NO_SHOW", { handoverAt: null, returnedAt: null });
    await resolve({ resolution: "HANDED_OVER" });
    expect(rental()).toMatchObject({ status: "ACTIVE", handoverAt: NOW });
  });

  it("offers only the decisions that fit the kind of dispute", async () => {
    seed("HANDOVER");
    expect(await resolve({ resolution: "NO_REFUND" })).toMatchObject({ ok: false, status: 400 });
    fake.reset();
    seed("RETURN_CONDITION");
    expect(await resolve({ resolution: "HANDED_OVER" })).toMatchObject({ ok: false, status: 400 });
  });

  it("refuses an admin who is a party to the rental", async () => {
    seed("RETURN_CONDITION", { renterId: "admin_9" });
    expect(await resolve({ resolution: "FULL_REFUND" })).toMatchObject({ ok: false, status: 403 });
    expect(dispute().status).toBe("OPEN");
  });

  it("decides once, even when two admins answer at the same time", async () => {
    seed("RETURN_CONDITION");
    const results = await Promise.all([
      resolve({ resolution: "FULL_REFUND" }),
      resolveDispute({
        disputeId: "d1",
        admin: { id: "admin_8" },
        resolution: "NO_REFUND",
        reason: "Other view",
        req: req(),
        now: NOW,
      }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ status: 409 });
    expect(fake.state.audit).toHaveLength(1);
    expect(await resolve({ resolution: "FULL_REFUND" })).toMatchObject({ ok: false, status: 409 });
  });

  it("answers 404 for an unknown dispute", async () => {
    expect(await resolve({ resolution: "FULL_REFUND" })).toMatchObject({ ok: false, status: 404 });
  });
});
