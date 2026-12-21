import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("./fake-instance");
  return { default: fake.db };
});

import { fake } from "./fake-instance";
import { escalateSilentReturns } from "@/lib/rentals/deadlines";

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
