import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";
import { makeRequest } from "@/tests/test/helpers";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAdmin: vi.fn(),
}));

import { requireAdmin } from "@/lib/auth-guard";
import { GET } from "@/app/api/v1/admin/attention/route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue({ id: "admin-1" } as any);
});

describe("GET /api/v1/admin/attention", () => {
  it("reports what needs an admin now", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-14T12:00:00.000Z"));
    try {
      prismaMock.rental.count.mockImplementation(async ({ where }: any) =>
        where.status === "REQUESTED" ? 3 : 5,
      );
      prismaMock.dispute.count.mockResolvedValue(4);
      prismaMock.endUser.count.mockResolvedValue(7);
      prismaMock.payment.count.mockResolvedValue(2);
      prismaMock.refund.count.mockResolvedValue(1);
      prismaMock.payout.count.mockResolvedValue(6);

      const res = await GET(makeRequest("/api/v1/admin/attention"));

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        attention: {
          pendingRentals: 3,
          unverifiedUsers: 7,
          refundsOwed: 1,
          payoutsOwed: 6,
          failedPayments24h: 2,
          openDisputes: 4,
          overdueRentals: 5,
        },
      });
      expect(prismaMock.dispute.count).toHaveBeenCalledWith({ where: { status: "OPEN" } });
      // Overdue: marked, or past its end day before the daily job runs (C2).
      expect(prismaMock.rental.count).toHaveBeenCalledWith({
        where: {
          deletedAt: null,
          OR: [
            { status: "OVERDUE" },
            { status: "ACTIVE", endDate: { lt: new Date("2026-12-14T00:00:00.000Z") } },
          ],
        },
      });
      expect(prismaMock.rental.count).toHaveBeenCalledWith({
        where: { status: "REQUESTED", deletedAt: null },
      });
      expect(prismaMock.endUser.count).toHaveBeenCalledWith({
        where: { isIdVerified: false, deletedAt: null },
      });
      expect(prismaMock.payment.count).toHaveBeenCalledWith({
        where: {
          status: "FAILED",
          createdAt: { gte: new Date("2026-12-13T12:00:00.000Z") },
        },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("is admin only", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("Unauthorized"));
    const res = await GET(makeRequest("/api/v1/admin/attention"));
    expect(res.status).toBe(401);
  });
});
