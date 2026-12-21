import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("./fake-instance");
  return { default: fake.db };
});

import { fake } from "./fake-instance";
import { changeRentalStatus } from "@/lib/rentals/actions";
import { objectToHandover } from "@/lib/rentals/reports";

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
