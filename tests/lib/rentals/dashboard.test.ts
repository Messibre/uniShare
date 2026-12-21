import { describe, it, expect } from "vitest";
import { ownerStats, renterStats } from "@/lib/rentals/dashboard";
import type { RentalStatus } from "@/lib/rentals/transitions";

const NOW = Date.parse("2026-12-18T12:00:00Z");
const HOUR = 3600_000;

function row(status: RentalStatus, side: "renter" | "owner", totalPrice: number, extra = {}) {
  return {
    renterId: side === "renter" ? "me" : "someone",
    ownerId: side === "owner" ? "me" : "someone",
    status,
    totalPrice,
    createdAt: new Date(NOW - HOUR).toISOString(),
    holdExpiresAt: new Date(NOW + HOUR).toISOString(),
    ...extra,
  };
}

const rentals = [
  // Mine as renter.
  row("REQUESTED", "renter", 100),
  row("REQUESTED", "renter", 100, { createdAt: new Date(NOW - 25 * HOUR).toISOString() }),
  row("AWAITING_PAYMENT", "renter", 200),
  row("AWAITING_PAYMENT", "renter", 200, { holdExpiresAt: new Date(NOW - 1).toISOString() }),
  row("CONFIRMED", "renter", 300),
  row("ACTIVE", "renter", 400.5),
  row("COMPLETED", "renter", 500),
  row("CANCELLED", "renter", 600), // paid then cancelled: refunded (C1)
  row("DECLINED", "renter", 700),
  row("EXPIRED", "renter", 800),
  // Mine as owner: never counted on the renter side.
  row("REQUESTED", "owner", 1000),
  row("REQUESTED", "owner", 1000),
  row("CONFIRMED", "owner", 1000),
  row("COMPLETED", "owner", 1000),
];

describe("dashboard counts", () => {
  it("counts only the viewer's rentals as renter, and spending only for paid ones", () => {
    expect(renterStats(rentals, "me", NOW)).toEqual({
      active: 2,
      awaitingOwner: 1,
      awaitingPayment: 1,
      spent: 300 + 400.5 + 500,
    });
  });

  it("counts only the viewer's items as owner", () => {
    expect(ownerStats(rentals, "me", NOW)).toEqual({ requests: 2, active: 1 });
  });

  it("counts nothing for someone with no rentals", () => {
    expect(renterStats(rentals, "nobody", NOW)).toEqual({
      active: 0,
      awaitingOwner: 0,
      awaitingPayment: 0,
      spent: 0,
    });
  });
});
