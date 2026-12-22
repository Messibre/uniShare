import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";
import { makeRequest } from "@/tests/test/helpers";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAdmin: vi.fn(),
}));

import { requireAdmin } from "@/lib/auth-guard";
import { GET } from "@/app/api/v1/admin/attention/route";

// The shared Prisma mock has no findFirst for these three.
Object.assign(prismaMock.dispute, { findFirst: vi.fn() });
Object.assign(prismaMock.refund, { findFirst: vi.fn() });
Object.assign(prismaMock.payout, { findFirst: vi.fn() });
const oldest = (model: "dispute" | "refund" | "payout") =>
  (prismaMock[model] as unknown as { findFirst: ReturnType<typeof vi.fn> }).findFirst;

const camera = { item: { name: "Camera" }, renter: { fullName: "Rahel" } };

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
        where.item ? (where.item.ownerType === "PLATFORM" ? 2 : 1) : where.status === "REQUESTED" ? 3 : 5,
      );
      prismaMock.rental.findFirst.mockImplementation(async ({ where }: { where: Record<string, unknown> }) =>
        where.status === "REQUESTED"
          ? { createdAt: new Date("2026-12-14T02:00:00.000Z"), ...camera }
          : { endDate: new Date("2026-12-10T00:00:00.000Z"), ...camera },
      );
      oldest("dispute").mockResolvedValue({
        createdAt: new Date("2026-12-13T09:00:00.000Z"),
        rental: camera,
      });
      oldest("refund").mockResolvedValue({
        createdAt: new Date("2026-12-12T09:00:00.000Z"),
        rental: camera,
      });
      oldest("payout").mockResolvedValue({
        createdAt: new Date("2026-12-11T09:00:00.000Z"),
        lender: { fullName: "Dawit" },
      });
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
          platformRequests: 2,
          ownerRequests: 1,
          oldest: {
            // B2: an owner, here an admin, has 24 hours to answer.
            platformRequests: { at: "2026-12-15T02:00:00.000Z", label: "Camera, Rahel" },
            overdueRentals: { at: "2026-12-10T00:00:00.000Z", label: "Camera, Rahel" },
            openDisputes: { at: "2026-12-13T09:00:00.000Z", label: "Camera, Rahel" },
            refundsOwed: { at: "2026-12-12T09:00:00.000Z", label: "Camera, Rahel" },
            payoutsOwed: { at: "2026-12-11T09:00:00.000Z", label: "Dawit" },
          },
        },
      });
      // Only requests an admin can still approve (B4), not every owner's.
      expect(prismaMock.rental.count).toHaveBeenCalledWith({
        where: {
          deletedAt: null,
          status: "REQUESTED",
          item: { ownerType: "PLATFORM" },
          createdAt: { gt: new Date("2026-12-13T12:00:00.000Z") },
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

  it("looks nothing up when nothing waits", async () => {
    for (const model of ["rental", "dispute", "endUser", "payment", "refund", "payout"] as const) {
      (prismaMock[model].count as unknown as Mock).mockResolvedValue(0);
    }
    const res = await GET(makeRequest("/api/v1/admin/attention"));
    expect((await res.json()).attention.oldest).toEqual({
      platformRequests: null,
      overdueRentals: null,
      openDisputes: null,
      refundsOwed: null,
      payoutsOwed: null,
    });
    expect(prismaMock.rental.findFirst).not.toHaveBeenCalled();
  });

  it("is admin only", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("Unauthorized"));
    const res = await GET(makeRequest("/api/v1/admin/attention"));
    expect(res.status).toBe(401);
  });
});
