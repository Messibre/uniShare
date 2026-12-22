import { describe, it, expect, beforeEach, vi } from "vitest";
import { PATCH } from "@/app/api/v1/admin/users/[id]/verify/route";
import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth-guard";

const { prismaMock } = vi.hoisted(() => {
  const prismaMock: any = {
    endUser: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    adminAuditLog: { create: vi.fn() },
  };
  prismaMock.$transaction = vi.fn((fn: any) => fn(prismaMock));
  return { prismaMock };
});

vi.mock("@/lib/prisma", () => ({
  default: prismaMock,
}));

vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAdmin: vi.fn(),
}));

const mockedUpdate = vi.mocked(prismaMock.endUser.update);

function patch(body: unknown, id = "user-123") {
  return PATCH(
    new NextRequest(`http://localhost:3000/api/admin/users/${id}/verify`, {
      method: "PATCH",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
    { params: Promise.resolve({ id }) },
  );
}

describe("PATCH /api/admin/users/[id]/verify – manual override (FAY-13)", () => {
  const mockUser = {
    id: "user-123",
    fullName: "Test User",
    email: "test@example.com",
    isIdVerified: true,
    verificationMethod: "ADMIN_MANUAL",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    (requireAdmin as any).mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    prismaMock.endUser.findUnique.mockResolvedValue({
      isIdVerified: false,
      verificationMethod: "NONE",
    });
  });

  it("verifies a user as ADMIN_MANUAL, stamped with the time", async () => {
    mockedUpdate.mockResolvedValue(mockUser);

    const response = await patch({ verified: true, reason: "Checked student ID in person" });
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.user).toMatchObject({ isIdVerified: true, verificationMethod: "ADMIN_MANUAL" });
    expect(mockedUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-123" },
        data: {
          isIdVerified: true,
          verificationMethod: "ADMIN_MANUAL",
          verifiedAt: expect.any(Date),
          verificationRevokedAt: null,
        },
      }),
    );
  });

  it("unverifies a user, clears the method and time, and marks the verification removed (FAY-15)", async () => {
    mockedUpdate.mockResolvedValue({ ...mockUser, isIdVerified: false, verificationMethod: "NONE" });

    const response = await patch({ verified: false, reason: "Second account of a banned user" });

    expect(response.status).toBe(200);
    expect(mockedUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          isIdVerified: false,
          verificationMethod: "NONE",
          verifiedAt: null,
          verificationRevokedAt: expect.any(Date),
        },
      }),
    );
  });

  it.each([
    ["missing", { verified: true }],
    ["blank", { verified: true, reason: "   " }],
    ["not a string", { verified: true, reason: 42 }],
    ["longer than 500 characters", { verified: true, reason: "x".repeat(501) }],
  ])("refuses a reason that is %s and changes nothing", async (_name, body) => {
    const response = await patch(body);

    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/reason/i);
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect(prismaMock.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it("answers 404 for a deleted user and changes nothing", async () => {
    // Behaves like the table: the row exists but is deleted.
    prismaMock.endUser.findUnique.mockImplementation(async ({ where }: any) =>
      "deletedAt" in where && where.deletedAt === null
        ? null
        : { isIdVerified: false, verificationMethod: "NONE", deletedAt: new Date() },
    );

    const response = await patch({ verified: true, reason: "Checked ID in person" });

    expect(response.status).toBe(404);
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect(prismaMock.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it("refuses a verified value that is not a boolean", async () => {
    const response = await patch({ verified: "true", reason: "ok" });

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("verified must be a boolean");
    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  it("returns 403 if not admin", async () => {
    (requireAdmin as any).mockRejectedValue(new Error("Forbidden – Admin access required"));

    const response = await patch({ verified: true, reason: "ok" });

    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe("Forbidden");
  });

  it("returns 500 when the update fails", async () => {
    mockedUpdate.mockRejectedValue(new Error("Record to update not found"));

    const response = await patch({ verified: true, reason: "ok" }, "user-999");

    expect(response.status).toBe(500);
    expect((await response.json()).error).toBe("Internal server error");
  });
});
