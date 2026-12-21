import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("./fake-instance");
  return { default: fake.db };
});

import { fake } from "./fake-instance";
import { changeRentalStatus } from "@/lib/rentals/actions";

const NOW = new Date("2026-12-18T09:00:00Z");
const HOUR = 3600_000;
const owner = { id: "owner_1", role: "STUDENT" };
const renterA = { id: "renter_a", role: "STUDENT" };
const admin = { id: "admin_9", role: "ADMIN" };

function rental(id: string, overrides: Record<string, any> = {}) {
  return {
    id,
    itemId: "item_1",
    renterId: "renter_a",
    ownerId: "owner_1",
    status: "REQUESTED",
    startDate: new Date("2026-12-20T00:00:00Z"),
    endDate: new Date("2026-12-22T00:00:00Z"),
    createdAt: new Date(NOW.getTime() - HOUR),
    holdExpiresAt: null,
    returnedAt: null,
    deletedAt: null,
    payments: [],
    ...overrides,
  };
}

const statusOf = (id: string) => fake.state.rentals.find((r) => r.id === id)!.status;
const approve = (rentalId: string, user = owner) =>
  changeRentalStatus({ rentalId, user, to: "AWAITING_PAYMENT", now: NOW });

beforeEach(() => {
  fake.reset();
  fake.state.items.push({ id: "item_1", status: "AVAILABLE", listingStatus: "PUBLISHED", ownerType: "USER" });
});

describe("approving a request", () => {
  it("holds the dates for 10 hours and records who approved", async () => {
    fake.state.rentals.push(rental("r1"));
    const result = await approve("r1");
    expect(result.ok).toBe(true);
    const row = fake.state.rentals[0];
    expect(row.status).toBe("AWAITING_PAYMENT");
    expect(row.holdExpiresAt).toEqual(new Date(NOW.getTime() + 10 * HOUR));
    expect(fake.state.logs).toEqual([
      expect.objectContaining({
        oldStatus: "REQUESTED",
        newStatus: "AWAITING_PAYMENT",
        actorId: "owner_1",
      }),
    ]);
  });

  it("two overlapping approvals at once produce exactly one hold", async () => {
    fake.state.rentals.push(
      rental("r1"),
      rental("r2", {
        renterId: "renter_b",
        startDate: new Date("2026-12-21T00:00:00Z"),
        endDate: new Date("2026-12-23T00:00:00Z"),
      }),
    );
    const results = await Promise.all([approve("r1"), approve("r2")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({
      status: 409,
      error: "Item is already booked for these dates",
    });
    expect(fake.state.rentals.filter((r) => r.status === "AWAITING_PAYMENT")).toHaveLength(1);
  });

  it("still produces one hold when only the database constraint stands in the way", async () => {
    fake.options.skipItemLock = true;
    fake.state.rentals.push(
      rental("r1"),
      rental("r2", { renterId: "renter_b", startDate: new Date("2026-12-21T00:00:00Z") }),
    );
    const results = await Promise.all([approve("r1"), approve("r2")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ status: 409 });
    expect(fake.state.rentals.filter((r) => r.status === "AWAITING_PAYMENT")).toHaveLength(1);
    // The losing transaction left no log line behind.
    expect(fake.state.logs).toHaveLength(1);
  });

  it("lets non-overlapping requests both be approved", async () => {
    fake.state.rentals.push(
      rental("r1"),
      // Starts the day r1 ends: half-open ranges do not overlap.
      rental("r2", {
        renterId: "renter_b",
        startDate: new Date("2026-12-22T00:00:00Z"),
        endDate: new Date("2026-12-24T00:00:00Z"),
      }),
    );
    const results = await Promise.all([approve("r1"), approve("r2")]);
    expect(results.every((r) => r.ok)).toBe(true);
  });

  it("expires an unpaid hold in the way, then holds the dates", async () => {
    fake.state.rentals.push(
      rental("old", {
        renterId: "renter_b",
        status: "AWAITING_PAYMENT",
        holdExpiresAt: new Date(NOW.getTime() - 1),
      }),
      rental("r1"),
    );
    const result = await approve("r1");
    expect(result.ok).toBe(true);
    expect(statusOf("old")).toBe("EXPIRED");
    expect(statusOf("r1")).toBe("AWAITING_PAYMENT");
  });

  it("refuses dates a paid booking covers", async () => {
    fake.state.rentals.push(rental("paid", { renterId: "renter_b", status: "CONFIRMED" }), rental("r1"));
    expect(await approve("r1")).toMatchObject({ ok: false, status: 409 });
    expect(statusOf("r1")).toBe("REQUESTED");
  });

  it("refuses dates an admin blocked", async () => {
    fake.state.blocks.push({
      id: "b1",
      itemId: "item_1",
      startDate: new Date("2026-12-21T00:00:00Z"),
      endDate: new Date("2026-12-25T00:00:00Z"),
    });
    fake.state.rentals.push(rental("r1"));
    expect(await approve("r1")).toEqual({
      ok: false,
      status: 409,
      error: "Item is not available on these dates",
    });
  });

  it("expires a request the owner answers after 24 hours", async () => {
    fake.state.rentals.push(rental("r1", { createdAt: new Date(NOW.getTime() - 24 * HOUR) }));
    expect(await approve("r1")).toMatchObject({ ok: false, status: 409 });
    expect(statusOf("r1")).toBe("EXPIRED");
    expect(fake.state.logs[0]).toMatchObject({ newStatus: "EXPIRED", actorId: null });
  });

  it("refuses once the start date has passed or the item is in maintenance", async () => {
    fake.state.rentals.push(rental("r1", { startDate: new Date(NOW.getTime() - HOUR) }));
    expect(await approve("r1")).toMatchObject({ ok: false, status: 409 });
    fake.state.rentals.push(rental("r2"));
    fake.state.items[0].status = "MAINTENANCE";
    expect(await approve("r2")).toMatchObject({ ok: false, status: 409 });
  });

  it.each(["PAUSED", "WITHDRAWN", "REMOVED"])(
    "holds nothing while the listing is %s, since the hold could not be paid",
    async (listingStatus) => {
      fake.state.rentals.push(rental("r1"));
      fake.state.items[0].listingStatus = listingStatus;
      expect(await approve("r1")).toMatchObject({ ok: false, status: 409 });
      expect(fake.state.rentals[0].status).toBe("REQUESTED");
    },
  );

  it("only the owner approves; any admin does for a platform item (B4)", async () => {
    fake.state.rentals.push(rental("r1"));
    expect(await approve("r1", renterA)).toMatchObject({ ok: false, status: 403 });
    expect(await approve("r1", admin)).toMatchObject({ ok: false, status: 403 });
    fake.state.items[0].ownerType = "PLATFORM";
    expect(await approve("r1", admin)).toMatchObject({ ok: true });
  });

  it("refuses strangers", async () => {
    fake.state.rentals.push(rental("r1"));
    expect(await approve("r1", { id: "x", role: "STUDENT" })).toMatchObject({ status: 403 });
  });
});

describe("other moves", () => {
  const move = (rentalId: string, user: { id: string; role: string }, to: any) =>
    changeRentalStatus({ rentalId, user, to, now: NOW });

  it("declines and withdraws requests; a request holds nothing", async () => {
    fake.state.rentals.push(rental("r1"), rental("r2", { renterId: "renter_b" }));
    expect(await move("r1", owner, "DECLINED")).toMatchObject({ ok: true });
    expect(await move("r2", { id: "renter_b", role: "STUDENT" }, "WITHDRAWN")).toMatchObject({
      ok: true,
    });
    expect(statusOf("r1")).toBe("DECLINED");
    expect(statusOf("r2")).toBe("WITHDRAWN");
  });

  it("lets the renter withdraw and the owner cancel during the hold", async () => {
    const hold = { status: "AWAITING_PAYMENT", holdExpiresAt: new Date(NOW.getTime() + HOUR) };
    fake.state.rentals.push(rental("r1", hold), rental("r2", { ...hold, startDate: new Date("2027-01-05") , endDate: new Date("2027-01-06") }));
    expect(await move("r1", renterA, "WITHDRAWN")).toMatchObject({ ok: true });
    expect(await move("r2", owner, "CANCELLED")).toMatchObject({ ok: true });
  });

  it("refuses to cancel a hold whose time ran out, and expires it", async () => {
    fake.state.rentals.push(
      rental("r1", { status: "AWAITING_PAYMENT", holdExpiresAt: new Date(NOW.getTime() - 1) }),
    );
    expect(await move("r1", owner, "CANCELLED")).toMatchObject({ ok: false, status: 409 });
    expect(statusOf("r1")).toBe("EXPIRED");
  });

  it("cancels a paid booking from either side and frees the listing", async () => {
    fake.state.items[0].status = "RENTED";
    fake.state.rentals.push(rental("r1", { status: "CONFIRMED" }));
    expect(await move("r1", renterA, "CANCELLED")).toMatchObject({ ok: true });
    expect(fake.state.items[0].status).toBe("AVAILABLE");
  });

  it("keeps the listing RENTED while another booking still holds it", async () => {
    fake.state.items[0].status = "RENTED";
    fake.state.rentals.push(
      rental("r1", { status: "CONFIRMED" }),
      rental("r2", { status: "CONFIRMED", startDate: new Date("2027-01-05"), endDate: new Date("2027-01-06") }),
    );
    expect(await move("r1", owner, "CANCELLED")).toMatchObject({ ok: true });
    expect(fake.state.items[0].status).toBe("RENTED");
  });

  it("picks up from the start day, and return records the time and frees the dates", async () => {
    fake.state.items[0].status = "RENTED";
    fake.state.rentals.push(rental("r1", { status: "CONFIRMED" }));
    expect(await move("r1", owner, "ACTIVE")).toMatchObject({ ok: false, status: 400 });

    const later = new Date("2026-12-20T10:00:00Z");
    expect(await changeRentalStatus({ rentalId: "r1", user: owner, to: "ACTIVE", now: later })).toMatchObject({ ok: true });
    expect(await changeRentalStatus({ rentalId: "r1", user: owner, to: "RETURN_PENDING", now: later })).toMatchObject({ ok: true });
    const row = fake.state.rentals[0];
    expect(row.status).toBe("RETURN_PENDING");
    expect(row.returnedAt).toEqual(later);
    expect(fake.state.items[0].status).toBe("AVAILABLE");
  });

  it("answers 403 for a move the role can never make and 400 for one it cannot make now", async () => {
    fake.state.rentals.push(rental("r1"));
    expect(await move("r1", renterA, "ACTIVE")).toMatchObject({ status: 403 });
    expect(await move("r1", owner, "RETURN_PENDING")).toMatchObject({ status: 400 });
  });
});
