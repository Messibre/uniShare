import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";
import { makeRequest } from "@/tests/test/helpers";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAdmin: vi.fn(),
}));

import { requireAdmin } from "@/lib/auth-guard";
import { GET } from "@/app/api/v1/admin/disputes/route";

const row = {
  id: "d1",
  kind: "RETURN_CONDITION",
  status: "OPEN",
  notes: "Strap torn",
  rental: {
    id: "r1",
    status: "DISPUTED",
    item: { id: "i1", name: "Camera", ownerType: "USER", deposit: 500 },
    renter: { id: "u1", fullName: "R", email: "r@x.et", phone: "0911" },
    owner: { id: "u2", fullName: "O", email: "o@x.et", phone: "0922" },
    payments: [{ type: "RENTAL_FEE", status: "SUCCESS", amount: 900 }],
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue({ id: "admin_1", role: "ADMIN" } as any);
});

describe("GET /api/v1/admin/disputes", () => {
  it("lists open disputes oldest first, with the deposit paid and no payment rows", async () => {
    prismaMock.dispute.findMany.mockResolvedValue([row]);
    const res = await GET(makeRequest("/api/v1/admin/disputes"));
    expect(res.status).toBe(200);
    const { disputes } = await res.json();
    expect(disputes[0].rental.deposit).toBe(500);
    expect(disputes[0].rental.payments).toBeUndefined();
    expect(disputes[0].rental.item).toEqual({ id: "i1", name: "Camera", ownerType: "USER" });
    // What a cancellation would give back: rent and deposit together.
    expect(disputes[0].rental.paid).toBe(900);
    expect(disputes[0].resolvedBy).toBeNull();
    expect(prismaMock.dispute.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "OPEN" }, orderBy: { createdAt: "asc" } }),
    );
  });

  it("lists the latest decided disputes on request", async () => {
    prismaMock.dispute.findMany.mockResolvedValue([
      { ...row, status: "RESOLVED", resolvedById: "admin_2" },
    ]);
    prismaMock.endUser.findMany.mockResolvedValue([{ id: "admin_2", fullName: "Hanna" }]);
    const res = await GET(
      makeRequest("/api/v1/admin/disputes", { searchParams: { status: "RESOLVED" } }),
    );
    expect((await res.json()).disputes[0].resolvedBy).toBe("Hanna");
    expect(prismaMock.dispute.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "RESOLVED" }, orderBy: { resolvedAt: "desc" } }),
    );
  });

  it("is for admins only", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error("Forbidden – Admin access required"));
    expect((await GET(makeRequest("/api/v1/admin/disputes"))).status).toBe(403);
  });
});
