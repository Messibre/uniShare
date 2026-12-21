import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("./fake-instance");
  return { default: fake.db };
});

import { fake } from "./fake-instance";
import { escalateSilentReturns, markOverdueRentals } from "@/lib/rentals/deadlines";

const HOUR = 3600_000;
const NOW = new Date("2026-12-23T03:00:00Z");

function rental(id: string, overrides: Record<string, any> = {}) {
  return {
    id,
    itemId: `item_${id}`,
    renterId: "renter_a",
    ownerId: "owner_1",
    status: "RETURN_PENDING",
    startDate: new Date("2026-12-20T00:00:00Z"),
    endDate: new Date("2026-12-22T00:00:00Z"),
    createdAt: new Date("2026-12-18T00:00:00Z"),
    returnedAt: new Date(NOW.getTime() - 24 * HOUR),
    deletedAt: null,
    ...overrides,
  };
}

const statusOf = (id: string) => fake.state.rentals.find((r) => r.id === id)!.status;

beforeEach(() => fake.reset());

describe("escalateSilentReturns (H5)", () => {
  it("sends a return to an admin when a side stayed silent for 24 hours", async () => {
    fake.state.rentals.push(
      rental("none"),
      rental("owner_silent", { renterCondition: "OK" }),
    );
    expect(await escalateSilentReturns({ now: NOW })).toBe(2);
    expect(statusOf("none")).toBe("DISPUTED");
    expect(statusOf("owner_silent")).toBe("DISPUTED");
    expect(fake.state.disputes).toEqual([
      expect.objectContaining({ rentalId: "none", kind: "RETURN_CONDITION", openedById: null }),
      expect.objectContaining({ rentalId: "owner_silent", kind: "RETURN_CONDITION", openedById: null }),
    ]);
    expect(fake.state.disputes[1].notes).toMatch(/owner/i);
    expect(fake.state.logs.every((l) => l.actorId === null)).toBe(true);
  });

  it("leaves returns still inside 24 hours, decided ones and deleted ones alone", async () => {
    fake.state.rentals.push(
      rental("recent", { returnedAt: new Date(NOW.getTime() - 23 * HOUR) }),
      rental("decided", { renterCondition: "OK", ownerCondition: "OK", depositOutcome: "FULL_REFUND" }),
      rental("deleted", { deletedAt: new Date() }),
      rental("active", { status: "ACTIVE", returnedAt: null }),
    );
    expect(await escalateSilentReturns({ now: NOW })).toBe(0);
    expect(fake.state.disputes).toEqual([]);
  });

  it("is safe to run again", async () => {
    fake.state.rentals.push(rental("none"));
    await escalateSilentReturns({ now: NOW });
    expect(await escalateSilentReturns({ now: NOW })).toBe(0);
    expect(fake.state.disputes).toHaveLength(1);
  });
});

describe("markOverdueRentals (C2)", () => {
  const active = (id: string, endDate: string, overrides: Record<string, any> = {}) =>
    rental(id, { status: "ACTIVE", returnedAt: null, endDate: new Date(endDate), ...overrides });

  it("marks an active rental overdue once its end day is over (UTC), with no fee", async () => {
    // NOW is 2026-12-23T03:00Z: the 22nd is over, the 23rd is not.
    fake.state.rentals.push(
      active("ended_22nd", "2026-12-22T00:00:00Z"),
      active("ends_today", "2026-12-23T00:00:00Z"),
      active("deleted", "2026-12-01T00:00:00Z", { deletedAt: new Date() }),
      rental("back", { endDate: new Date("2026-12-01T00:00:00Z") }),
    );
    expect(await markOverdueRentals({ now: NOW })).toBe(1);
    expect(statusOf("ended_22nd")).toBe("OVERDUE");
    expect(statusOf("ends_today")).toBe("ACTIVE");
    expect(statusOf("deleted")).toBe("ACTIVE");
    expect(statusOf("back")).toBe("RETURN_PENDING");
    expect(fake.state.logs).toEqual([
      expect.objectContaining({ oldStatus: "ACTIVE", newStatus: "OVERDUE", actorId: null }),
    ]);
  });

  it("counts an end date stored at any time of day by its day", async () => {
    fake.state.rentals.push(active("late_on_22nd", "2026-12-22T21:30:00Z"));
    expect(await markOverdueRentals({ now: new Date("2026-12-22T23:59:00Z") })).toBe(0);
    expect(await markOverdueRentals({ now: new Date("2026-12-23T00:00:00Z") })).toBe(1);
  });

  it("is safe to run again", async () => {
    fake.state.rentals.push(active("r1", "2026-12-21T00:00:00Z"));
    await markOverdueRentals({ now: NOW });
    expect(await markOverdueRentals({ now: NOW })).toBe(0);
    expect(fake.state.logs).toHaveLength(1);
  });
});
