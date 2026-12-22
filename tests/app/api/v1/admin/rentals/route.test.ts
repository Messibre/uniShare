import { describe, it, expect, beforeEach, vi, type Mock } from "vitest";
import { GET } from "@/app/api/v1/admin/rentals/route";
import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-guard";

vi.mock("@/lib/prisma", () => ({
  default: {
    rental: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAdmin: vi.fn(),
}));

describe("GET /api/admin/rentals – Admin View All Rentals", () => {
  const mockRentals = [
    {
      id: "rental-1",
      status: "REQUESTED",
      totalPrice: 250,
      startDate: new Date("2026-08-01"),
      endDate: new Date("2026-08-05"),
      createdAt: new Date("2026-08-01"),
      item: {
        id: "item-1",
        name: "Camera",
        owner: { id: "owner-1", fullName: "Owner 1", email: "owner@test.com" },
      },
      renter: {
        id: "renter-1",
        fullName: "Renter 1",
        email: "renter@test.com",
      },
      owner: { id: "owner-1", fullName: "Owner 1", email: "owner@test.com" },
      statusLogs: [],
      payments: [],
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return the first page of rentals, newest first", async () => {
    (requireAdmin as any).mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    (prisma.rental.findMany as any).mockResolvedValue(mockRentals);
    (prisma.rental.count as any).mockResolvedValue(1);

    const req = new NextRequest("http://localhost:3000/api/admin/rentals", {
      method: "GET",
    });

    const response = await GET(req);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.rentals).toHaveLength(1);
    expect(data.rentals[0].id).toBe("rental-1");
    expect(data.nextCursor).toBeNull();

    expect(prisma.rental.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        // A deleted rental has no page to open, so it is not listed.
        where: { deletedAt: null },
        include: {
          item: expect.any(Object),
          renter: expect.any(Object),
          owner: expect.any(Object),
          payments: { select: { status: true } },
          refunds: { select: { status: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 21,
      }),
    );
  });

  it("should filter by status", async () => {
    (requireAdmin as any).mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    (prisma.rental.findMany as any).mockResolvedValue([]);
    (prisma.rental.count as any).mockResolvedValue(0);

    const req = new NextRequest(
      "http://localhost:3000/api/admin/rentals?status=REQUESTED",
      { method: "GET" },
    );

    await GET(req);

    expect(prisma.rental.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deletedAt: null, status: "REQUESTED" },
      }),
    );
  });

  it("should filter by userId (renter or owner)", async () => {
    (requireAdmin as any).mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    (prisma.rental.findMany as any).mockResolvedValue([]);
    (prisma.rental.count as any).mockResolvedValue(0);

    const req = new NextRequest(
      "http://localhost:3000/api/admin/rentals?userId=user-123",
      { method: "GET" },
    );

    await GET(req);

    expect(prisma.rental.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          deletedAt: null,
          AND: [{ OR: [{ renterId: "user-123" }, { ownerId: "user-123" }] }],
        },
      }),
    );
  });

  const whereFor = async (query: string) => {
    (requireAdmin as unknown as Mock).mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    (prisma.rental.findMany as unknown as Mock).mockResolvedValue([]);
    await GET(new NextRequest(`http://localhost:3000/api/admin/rentals?${query}`));
    return (prisma.rental.findMany as unknown as Mock).mock.calls[0][0].where;
  };

  it("lists as overdue what the queue counts as overdue (C2)", async () => {
    const where = await whereFor("status=OVERDUE");
    expect(where.status).toBeUndefined();
    expect(where.AND).toEqual([
      {
        OR: [{ status: "OVERDUE" }, { status: "ACTIVE", endDate: { lt: expect.any(Date) } }],
      },
    ]);
  });

  it("lists the platform requests an admin can still answer (B2, B4)", async () => {
    const where = await whereFor("status=REQUESTED&ownerType=PLATFORM");
    expect(where.AND).toEqual([
      {
        status: "REQUESTED",
        item: { ownerType: "PLATFORM" },
        createdAt: { gt: expect.any(Date) },
      },
    ]);
  });

  it("lists the requests that still wait for their owner", async () => {
    const owners = await whereFor("status=REQUESTED&ownerType=USER");
    expect(owners.AND).toEqual([
      {
        status: "REQUESTED",
        item: { ownerType: "USER" },
        createdAt: { gt: expect.any(Date) },
      },
    ]);
  });

  it("says if a rental was paid, even when a later try failed", async () => {
    (requireAdmin as unknown as Mock).mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    (prisma.rental.findMany as unknown as Mock).mockResolvedValue([
      { ...mockRentals[0], payments: [{ status: "FAILED" }, { status: "SUCCESS" }], refunds: [{ status: "OWED" }] },
      { ...mockRentals[0], id: "rental-2", payments: [], refunds: [] },
    ]);
    const res = await GET(new NextRequest("http://localhost:3000/api/admin/rentals"));
    const { rentals } = await res.json();
    expect(rentals[0]).toMatchObject({ payment: "SUCCESS", refundOwed: true });
    expect(rentals[1]).toMatchObject({ payment: null, refundOwed: false });
    expect(rentals[0].payments).toBeUndefined();
  });

  it("should return 403 if not admin", async () => {
    (requireAdmin as any).mockRejectedValue(
      new Error("Forbidden – Admin access required"),
    );

    const req = new NextRequest("http://localhost:3000/api/admin/rentals", {
      method: "GET",
    });

    const response = await GET(req);
    const data = await response.json();

    expect(response.status).toBe(403);
    expect(data.error).toBe("Forbidden");
  });
});
