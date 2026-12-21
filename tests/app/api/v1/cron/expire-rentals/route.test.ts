import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("@/lib/rental-expiry", () => ({
  expireDueRentals: vi.fn().mockResolvedValue(3),
}));

vi.mock("@/lib/rentals/deadlines", () => ({
  escalateSilentReturns: vi.fn().mockResolvedValue(2),
  markOverdueRentals: vi.fn().mockResolvedValue(4),
}));

vi.mock("@/lib/settlement/settle", () => ({
  settleReadyRentals: vi.fn().mockResolvedValue(1),
}));

vi.mock("@/lib/notifications", () => ({
  notifyExpiringHolds: vi.fn().mockResolvedValue(5),
}));

import { expireDueRentals } from "@/lib/rental-expiry";
import { escalateSilentReturns, markOverdueRentals } from "@/lib/rentals/deadlines";
import { settleReadyRentals } from "@/lib/settlement/settle";
import { notifyExpiringHolds } from "@/lib/notifications";
import { GET } from "@/app/api/v1/cron/expire-rentals/route";
import { makeRequest } from "@/tests/test/helpers";

const call = (authorization?: string) =>
  GET(
    makeRequest("/api/v1/cron/expire-rentals", {
      headers: authorization ? { authorization } : {},
    }),
  );

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/v1/cron/expire-rentals", () => {
  it("runs every rental deadline when called with the cron secret", async () => {
    vi.stubEnv("CRON_SECRET", "s".repeat(32));
    const res = await call(`Bearer ${"s".repeat(32)}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ expired: 3, overdue: 4, escalated: 2, completed: 1, reminded: 5 });
    expect(settleReadyRentals).toHaveBeenCalled();
    expect(notifyExpiringHolds).toHaveBeenCalledWith({ now: expect.any(Date) });
  });

  it("refuses a wrong or missing secret", async () => {
    vi.stubEnv("CRON_SECRET", "s".repeat(32));
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call()).status).toBe(401);
    expect(expireDueRentals).not.toHaveBeenCalled();
    expect(escalateSilentReturns).not.toHaveBeenCalled();
    expect(markOverdueRentals).not.toHaveBeenCalled();
    expect(settleReadyRentals).not.toHaveBeenCalled();
    expect(notifyExpiringHolds).not.toHaveBeenCalled();
  });

  it("refuses everyone when CRON_SECRET is not set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    expect((await call("Bearer undefined")).status).toBe(401);
    expect(expireDueRentals).not.toHaveBeenCalled();
  });
});
