import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("./fake-instance");
  return { default: fake.db };
});

import { fake } from "./fake-instance";
import { changeRentalStatus } from "@/lib/rentals/actions";
import {
  confirmCondition,
  objectToHandover,
  reportMissingItem,
  reportNoShow,
} from "@/lib/rentals/reports";
import { isReadyForCompletion } from "@/lib/rentals/transitions";

const HOUR = 3600_000;
const START = new Date("2026-12-20T00:00:00Z");
const owner = { id: "owner_1", role: "STUDENT" };
const renter = { id: "renter_a", role: "STUDENT" };

function rental(id: string, overrides: Record<string, any> = {}) {
  return {
    id,
    itemId: "item_1",
    renterId: "renter_a",
    ownerId: "owner_1",
    status: "CONFIRMED",
    startDate: START,
    endDate: new Date("2026-12-22T00:00:00Z"),
    createdAt: new Date("2026-12-18T00:00:00Z"),
    holdExpiresAt: null,
    returnedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

const row = (id = "r1") => fake.state.rentals.find((r) => r.id === id)!;

beforeEach(() => {
  fake.reset();
  fake.state.items.push({ id: "item_1", status: "RENTED", listingStatus: "PUBLISHED", ownerType: "USER" });
});

describe("handover (H1)", () => {
  const handedOver = new Date("2026-12-20T10:00:00Z");

  it("records when the lender confirmed the handover", async () => {
    fake.state.rentals.push(rental("r1"));
    const result = await changeRentalStatus({ rentalId: "r1", user: owner, to: "ACTIVE", now: handedOver });
    expect(result.ok).toBe(true);
    expect(row()).toMatchObject({ status: "ACTIVE", handoverAt: handedOver });
  });

  it("lets the renter object within 24 hours, which opens a handover dispute", async () => {
    fake.state.rentals.push(rental("r1", { status: "ACTIVE", handoverAt: handedOver }));
    const result = await objectToHandover({
      rentalId: "r1",
      user: renter,
      note: "The lens was cracked",
      now: new Date(handedOver.getTime() + 23 * HOUR),
    });
    expect(result.ok).toBe(true);
    expect(row().status).toBe("DISPUTED");
    expect(fake.state.disputes).toEqual([
      expect.objectContaining({
        rentalId: "r1",
        kind: "HANDOVER",
        status: "OPEN",
        openedById: "renter_a",
        notes: "The lens was cracked",
      }),
    ]);
    expect(fake.state.logs.at(-1)).toMatchObject({ oldStatus: "ACTIVE", newStatus: "DISPUTED", actorId: "renter_a" });
  });

  it("refuses an objection after 24 hours", async () => {
    fake.state.rentals.push(rental("r1", { status: "ACTIVE", handoverAt: handedOver }));
    const late = await objectToHandover({
      rentalId: "r1",
      user: renter,
      note: "Too late",
      now: new Date(handedOver.getTime() + 24 * HOUR),
    });
    expect(late).toMatchObject({ ok: false, status: 409 });
    expect(row().status).toBe("ACTIVE");
    expect(fake.state.disputes).toEqual([]);
  });

  it("lets only the renter object, and only once", async () => {
    fake.state.rentals.push(rental("r1", { status: "ACTIVE", handoverAt: handedOver }));
    const now = new Date(handedOver.getTime() + HOUR);
    expect(await objectToHandover({ rentalId: "r1", user: owner, note: "x", now })).toMatchObject({
      ok: false,
      status: 403,
    });
    // An admin already decided an earlier objection: the handover stands.
    fake.state.disputes.push({ id: "d0", rentalId: "r1", kind: "HANDOVER", status: "RESOLVED" });
    expect(await objectToHandover({ rentalId: "r1", user: renter, note: "again", now })).toMatchObject({
      ok: false,
      status: 409,
    });
  });

  it("has nothing to object to before the handover", async () => {
    fake.state.rentals.push(rental("r1"));
    const result = await objectToHandover({ rentalId: "r1", user: renter, note: "x", now: handedOver });
    expect(result).toMatchObject({ ok: false, status: 409 });
  });
});

describe("no-show (C4)", () => {
  const afterStart = new Date("2026-12-20T15:00:00Z");
  const newStart = new Date("2026-12-27T00:00:00Z");

  it("reschedules once to new dates of the same length, and logs it", async () => {
    fake.state.rentals.push(rental("r1"));
    const result = await reportNoShow({
      rentalId: "r1",
      user: renter,
      newStartDate: newStart,
      note: "Waited an hour at the library",
      now: afterStart,
    });
    expect(result.ok).toBe(true);
    expect(row()).toMatchObject({
      status: "CONFIRMED",
      startDate: newStart,
      endDate: new Date("2026-12-29T00:00:00Z"),
      rescheduledAt: afterStart,
    });
    expect(fake.state.logs.at(-1)).toMatchObject({
      oldStatus: "CONFIRMED",
      newStatus: "CONFIRMED",
      actorId: "renter_a",
    });
    expect(fake.state.logs.at(-1)!.note).toContain("Waited an hour at the library");
    expect(fake.state.disputes).toEqual([]);
  });

  it("sends a second no-show to an admin, forfeiting nothing", async () => {
    fake.state.rentals.push(rental("r1", { rescheduledAt: new Date("2026-12-19T00:00:00Z") }));
    const result = await reportNoShow({ rentalId: "r1", user: owner, now: afterStart });
    expect(result.ok).toBe(true);
    expect(row().status).toBe("DISPUTED");
    expect(row().depositOutcome).toBeUndefined();
    expect(fake.state.disputes).toEqual([
      expect.objectContaining({ kind: "NO_SHOW", openedById: "owner_1", status: "OPEN" }),
    ]);
  });

  it("needs new dates for the first no-show", async () => {
    fake.state.rentals.push(rental("r1"));
    expect(await reportNoShow({ rentalId: "r1", user: renter, now: afterStart })).toMatchObject({
      ok: false,
      status: 400,
    });
  });

  it("refuses before the start day, outside CONFIRMED, and for strangers", async () => {
    fake.state.rentals.push(rental("r1"), rental("r2", { status: "ACTIVE" }));
    const before = new Date("2026-12-19T23:00:00Z");
    expect(
      await reportNoShow({ rentalId: "r1", user: renter, newStartDate: newStart, now: before }),
    ).toMatchObject({ ok: false, status: 409 });
    expect(
      await reportNoShow({ rentalId: "r2", user: renter, newStartDate: newStart, now: afterStart }),
    ).toMatchObject({ ok: false, status: 409 });
    expect(
      await reportNoShow({
        rentalId: "r1",
        user: { id: "admin_9", role: "ADMIN" },
        newStartDate: newStart,
        now: afterStart,
      }),
    ).toMatchObject({ ok: false, status: 403 });
  });

  it("refuses new dates in the past or today", async () => {
    fake.state.rentals.push(rental("r1"));
    const today = new Date("2026-12-20T00:00:00Z");
    expect(
      await reportNoShow({ rentalId: "r1", user: renter, newStartDate: today, now: afterStart }),
    ).toMatchObject({ ok: false, status: 400 });
    expect(row().startDate).toEqual(START);
  });

  it("refuses new dates another booking or an admin block holds", async () => {
    fake.state.rentals.push(
      rental("r1"),
      rental("other", {
        renterId: "renter_b",
        startDate: new Date("2026-12-28T00:00:00Z"),
        endDate: new Date("2026-12-30T00:00:00Z"),
      }),
    );
    const clash = await reportNoShow({ rentalId: "r1", user: renter, newStartDate: newStart, now: afterStart });
    expect(clash).toMatchObject({ ok: false, status: 409, error: "Item is already booked for these dates" });
    expect(row().startDate).toEqual(START);
    expect(row().rescheduledAt).toBeUndefined();

    fake.state.blocks.push({
      id: "b1",
      itemId: "item_1",
      startDate: new Date("2027-01-05T00:00:00Z"),
      endDate: new Date("2027-01-06T00:00:00Z"),
    });
    const blocked = await reportNoShow({
      rentalId: "r1",
      user: renter,
      newStartDate: new Date("2027-01-04T00:00:00Z"),
      now: afterStart,
    });
    expect(blocked).toMatchObject({ ok: false, status: 409 });
  });

  it("is refused by the database constraint even when the check is raced", async () => {
    fake.options.skipItemLock = true;
    fake.state.rentals.push(
      rental("r1"),
      rental("r2", {
        renterId: "renter_b",
        startDate: new Date("2026-12-23T00:00:00Z"),
        endDate: new Date("2026-12-25T00:00:00Z"),
      }),
    );
    const results = await Promise.all([
      reportNoShow({ rentalId: "r1", user: renter, newStartDate: newStart, now: afterStart }),
      reportNoShow({
        rentalId: "r2",
        user: { id: "renter_b", role: "STUDENT" },
        newStartDate: newStart,
        now: new Date("2026-12-23T12:00:00Z"),
      }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ status: 409 });
  });
});

describe("return condition (H5)", () => {
  const returned = new Date("2026-12-22T10:00:00Z");
  const soon = new Date(returned.getTime() + 2 * HOUR);
  const back = (overrides: Record<string, any> = {}) =>
    rental("r1", { status: "RETURN_PENDING", handoverAt: START, returnedAt: returned, ...overrides });

  it("records the return from either side with the time", async () => {
    fake.state.rentals.push(rental("r1", { status: "ACTIVE", handoverAt: START }));
    const result = await changeRentalStatus({ rentalId: "r1", user: renter, to: "RETURN_PENDING", now: returned });
    expect(result.ok).toBe(true);
    expect(row()).toMatchObject({ status: "RETURN_PENDING", returnedAt: returned });
  });

  it("decides a full deposit refund once both sides say OK, and completes the rental", async () => {
    fake.state.rentals.push(back());
    fake.state.ledger.push(
      { rentalId: "r1", paymentId: "pay_1", type: "RENT_RECEIVED", amount: 200, party: "BORROWER", partyUserId: "renter_a", idempotencyKey: "RENT_RECEIVED:pay_1" },
      { rentalId: "r1", paymentId: "pay_1", type: "DEPOSIT_RECEIVED", amount: 500, party: "BORROWER", partyUserId: "renter_a", idempotencyKey: "DEPOSIT_RECEIVED:pay_1" },
    );
    expect(await confirmCondition({ rentalId: "r1", user: renter, verdict: "OK", now: soon })).toMatchObject({ ok: true });
    expect(row().depositOutcome).toBeUndefined();
    expect(isReadyForCompletion(row() as any)).toBe(false);

    const photoUrl = "https://res.cloudinary.com/demo/image/upload/v1/back.jpg";
    expect(
      await confirmCondition({ rentalId: "r1", user: owner, verdict: "OK", photoUrl, now: soon }),
    ).toMatchObject({ ok: true });
    expect(row()).toMatchObject({
      status: "COMPLETED",
      renterCondition: "OK",
      ownerCondition: "OK",
      ownerConditionPhotoUrl: photoUrl,
      depositOutcome: "FULL_REFUND",
      depositToLender: 0,
    });
    expect(fake.state.disputes).toEqual([]);
    expect(fake.state.ledger.map((e) => [e.type, e.amount])).toEqual([
      ["RENT_RECEIVED", 200],
      ["DEPOSIT_RECEIVED", 500],
      ["COMMISSION", 20],
      ["LENDER_EARNING", 180],
      ["DEPOSIT_RELEASED", 500],
    ]);
    expect(fake.state.refunds).toEqual([expect.objectContaining({ amount: 500, reason: "DEPOSIT", status: "OWED" })]);
  });

  it("sends a reported problem to an admin, keeping the note", async () => {
    fake.state.rentals.push(back({ renterCondition: "OK" }));
    const result = await confirmCondition({
      rentalId: "r1",
      user: owner,
      verdict: "PROBLEM",
      note: "Strap torn",
      now: soon,
    });
    expect(result.ok).toBe(true);
    expect(row()).toMatchObject({ status: "DISPUTED", ownerCondition: "PROBLEM", ownerConditionNote: "Strap torn" });
    expect(row().depositOutcome).toBeUndefined();
    expect(fake.state.disputes).toEqual([
      expect.objectContaining({ kind: "RETURN_CONDITION", openedById: "owner_1", notes: "Strap torn" }),
    ]);
  });

  it("still takes the other side's verdict as evidence once disputed", async () => {
    fake.state.rentals.push(back({ status: "DISPUTED", ownerCondition: "PROBLEM", ownerConditionNote: "Strap torn" }));
    const result = await confirmCondition({ rentalId: "r1", user: renter, verdict: "OK", now: soon });
    expect(result.ok).toBe(true);
    expect(row()).toMatchObject({ status: "DISPUTED", renterCondition: "OK" });
    expect(row().depositOutcome).toBeUndefined();
  });

  it("takes each side's answer once", async () => {
    fake.state.rentals.push(back({ renterCondition: "OK" }));
    expect(await confirmCondition({ rentalId: "r1", user: renter, verdict: "PROBLEM", note: "x", now: soon })).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(row().renterCondition).toBe("OK");
  });

  it("treats silence past 24 hours as a dispute, never as consent", async () => {
    fake.state.rentals.push(back({ renterCondition: "OK" }));
    const late = new Date(returned.getTime() + 24 * HOUR);
    const result = await confirmCondition({ rentalId: "r1", user: owner, verdict: "OK", now: late });
    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(row().status).toBe("DISPUTED");
    expect(row().ownerCondition).toBeUndefined();
    expect(fake.state.disputes).toEqual([
      expect.objectContaining({ kind: "RETURN_CONDITION", openedById: null }),
    ]);
  });

  it("refuses before the return, after the outcome, and from a non-party admin", async () => {
    fake.state.rentals.push(rental("r1", { status: "ACTIVE" }));
    expect(await confirmCondition({ rentalId: "r1", user: renter, verdict: "OK", now: soon })).toMatchObject({ status: 409 });
    fake.reset();
    fake.state.rentals.push(back({ depositOutcome: "FULL_REFUND" }));
    expect(await confirmCondition({ rentalId: "r1", user: renter, verdict: "OK", now: soon })).toMatchObject({ status: 409 });
    expect(
      await confirmCondition({ rentalId: "r1", user: { id: "admin_9", role: "ADMIN" }, verdict: "OK", now: soon }),
    ).toMatchObject({ status: 403 });
  });
});

describe("missing item (H6)", () => {
  it("lets the owner send an overdue rental to an admin", async () => {
    fake.state.rentals.push(rental("r1", { status: "OVERDUE", handoverAt: START }));
    const result = await reportMissingItem({ rentalId: "r1", user: owner, note: "No reply for 3 days" });
    expect(result.ok).toBe(true);
    expect(row().status).toBe("DISPUTED");
    expect(fake.state.disputes).toEqual([
      expect.objectContaining({ kind: "MISSING_ITEM", openedById: "owner_1", notes: "No reply for 3 days" }),
    ]);
  });

  it("is for the owner of an overdue rental only", async () => {
    fake.state.rentals.push(rental("r1", { status: "OVERDUE" }), rental("r2", { status: "ACTIVE" }));
    expect(await reportMissingItem({ rentalId: "r1", user: renter, note: "x" })).toMatchObject({ status: 403 });
    expect(await reportMissingItem({ rentalId: "r2", user: owner, note: "x" })).toMatchObject({ status: 409 });
  });
});
