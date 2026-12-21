import { describe, it, expect } from "vitest";
import { paymentView, timeLeft } from "@/components/rentals/payment-view";

const NOW = Date.parse("2026-12-18T12:00:00Z");

describe("paymentView", () => {
  const base = { createdAt: "2026-12-18T10:00:00.000Z", payments: [] };

  it("counts a request down to the owner's 24-hour deadline", () => {
    expect(paymentView({ ...base, status: "REQUESTED" })).toEqual({
      state: "awaiting_approval",
      deadline: new Date("2026-12-19T10:00:00.000Z"),
    });
  });

  it("counts an approved hold down to holdExpiresAt", () => {
    const view = paymentView({
      ...base,
      status: "AWAITING_PAYMENT",
      holdExpiresAt: "2026-12-18T20:00:00.000Z",
    });
    expect(view).toEqual({ state: "not_paid", deadline: new Date("2026-12-18T20:00:00.000Z") });
  });

  it("has nothing to pay once a rental is declined, expired or withdrawn", () => {
    for (const status of ["DECLINED", "EXPIRED", "WITHDRAWN"] as const) {
      expect(paymentView({ ...base, status })).toEqual({ state: "closed" });
    }
  });
});

describe("timeLeft", () => {
  it("says minutes under an hour and hours with minutes above", () => {
    expect(timeLeft(new Date(NOW + 60_000), NOW)).toBe("1 minute");
    expect(timeLeft(new Date(NOW + 18 * 60_000), NOW)).toBe("18 minutes");
    expect(timeLeft(new Date(NOW + 60 * 60_000), NOW)).toBe("1 hour");
    expect(timeLeft(new Date(NOW + (9 * 60 + 5) * 60_000), NOW)).toBe("9 hours 5 minutes");
    expect(timeLeft(new Date(NOW), NOW)).toBeNull();
  });
});
