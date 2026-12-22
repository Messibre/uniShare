import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("./rentals/fake-instance");
  return { default: fake.db };
});

import { fake } from "./rentals/fake-instance";
import { expireDueRentals } from "@/lib/rental-expiry";

const NOW = new Date("2026-12-18T12:00:00Z");
const HOUR = 3600_000;
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR);

function rental(id: string, overrides: Record<string, any>) {
  return {
    id,
    itemId: "item_1",
    renterId: "renter_1",
    ownerId: "owner_1",
    status: "REQUESTED",
    startDate: new Date("2026-12-25T00:00:00Z"),
    endDate: new Date("2026-12-27T00:00:00Z"),
    createdAt: ago(1),
    holdExpiresAt: null,
    returnedAt: null,
    deletedAt: null,
    payments: [],
    ...overrides,
  };
}

const statuses = () => Object.fromEntries(fake.state.rentals.map((r) => [r.id, r.status]));

beforeEach(() => {
  fake.reset();
  fake.state.items.push({ id: "item_1", listingStatus: "PUBLISHED" });
  fake.state.rentals.push(
    rental("unanswered", { createdAt: ago(24) }),
    rental("fresh-request", { createdAt: ago(23.9) }),
    rental("unpaid-hold", { status: "AWAITING_PAYMENT", holdExpiresAt: ago(0.01) }),
    rental("live-hold", { status: "AWAITING_PAYMENT", holdExpiresAt: new Date(NOW.getTime() + HOUR) }),
    rental("paid", { status: "CONFIRMED", createdAt: ago(48), holdExpiresAt: ago(30) }),
    rental("deleted", { createdAt: ago(48), deletedAt: ago(1) }),
  );
});

describe("expireDueRentals()", () => {
  it("expires requests unanswered for 24 hours and holds past their time", async () => {
    expect(await expireDueRentals({ now: NOW })).toBe(2);
    expect(statuses()).toEqual({
      unanswered: "EXPIRED",
      "fresh-request": "REQUESTED",
      "unpaid-hold": "EXPIRED",
      "live-hold": "AWAITING_PAYMENT",
      paid: "CONFIRMED",
      deleted: "REQUESTED",
    });
    expect(fake.state.logs).toEqual([
      expect.objectContaining({
        rentalId: "unanswered",
        oldStatus: "REQUESTED",
        newStatus: "EXPIRED",
        actorId: null,
        note: expect.stringContaining("24 hours"),
      }),
      expect.objectContaining({
        rentalId: "unpaid-hold",
        oldStatus: "AWAITING_PAYMENT",
        newStatus: "EXPIRED",
        actorId: null,
      }),
    ]);
  });

  it("is idempotent: a second run changes nothing and logs nothing", async () => {
    await expireDueRentals({ now: NOW });
    const after = statuses();
    const logs = fake.state.logs.length;

    expect(await expireDueRentals({ now: NOW })).toBe(0);
    expect(statuses()).toEqual(after);
    expect(fake.state.logs).toHaveLength(logs);
  });

  it("two runs at once expire each rental once", async () => {
    const counts = await Promise.all([expireDueRentals({ now: NOW }), expireDueRentals({ now: NOW })]);
    expect(counts[0] + counts[1]).toBe(2);
    expect(fake.state.logs).toHaveLength(2);
  });

  it("leaves a hold alone once a payment confirmed it", async () => {
    fake.state.rentals.find((r) => r.id === "unpaid-hold")!.payments = [{ status: "SUCCESS" }];
    expect(await expireDueRentals({ now: NOW })).toBe(1);
    expect(statuses()["unpaid-hold"]).toBe("AWAITING_PAYMENT");
  });
});
