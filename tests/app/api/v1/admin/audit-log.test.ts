import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";
import { makeRequest, ctx } from "@/tests/test/helpers";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAdmin: vi.fn(),
}));

import { requireAdmin } from "@/lib/auth-guard";
import { PATCH as verifyUser } from "@/app/api/v1/admin/users/[id]/verify/route";
import { DELETE as deleteUser } from "@/app/api/v1/admin/users/[id]/route";
import { POST as createItem } from "@/app/api/v1/admin/items/route";
import { DELETE as removeItem } from "@/app/api/v1/admin/items/[id]/route";
import { DELETE as deleteRental } from "@/app/api/v1/rentals/[id]/route";
import { GET as listAudit } from "@/app/api/v1/admin/audit/route";

// A transaction client separate from the plain client, so a test can tell a
// write made inside the transaction from one made outside it.
type Fn = ReturnType<typeof vi.fn>;
const tx: Record<string, Record<string, Fn>> = Object.fromEntries(
  Object.entries(prismaMock)
    .filter(([key]) => !key.startsWith("$"))
    .map(([model, methods]) => [
      model,
      Object.fromEntries(Object.keys(methods).map((name) => [name, vi.fn()])),
    ]),
);

const admin = { id: "admin-1", role: "ADMIN", isDemoAdmin: false };
const headers = { "x-forwarded-for": "196.188.1.2" };

function auditRows() {
  return tx.adminAuditLog.create.mock.calls.map(([arg]) => arg.data);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAdmin).mockResolvedValue(admin as any);
  prismaMock.$transaction.mockImplementation(async (fn: any) => fn(tx));
});

describe("admin audit log", () => {
  it("records a verify with the old and new status, the method and the reason", async () => {
    tx.endUser.findUnique.mockResolvedValue({ isIdVerified: false, verificationMethod: "NONE" });
    tx.endUser.update.mockResolvedValue({
      id: "u1",
      fullName: "Abebe",
      email: "a@aau.edu.et",
      isIdVerified: true,
      verificationMethod: "ADMIN_MANUAL",
    });

    const res = await verifyUser(
      makeRequest("/api/v1/admin/users/u1/verify", {
        method: "PATCH",
        body: { verified: true, reason: "Fayda down, checked ID in person" },
        headers,
      }),
      ctx({ id: "u1" }),
    );

    expect(res.status).toBe(200);
    expect(auditRows()).toEqual([
      {
        adminId: "admin-1",
        action: "USER_VERIFY",
        targetType: "USER",
        targetId: "u1",
        before: { isIdVerified: false, verificationMethod: "NONE" },
        after: {
          isIdVerified: true,
          verificationMethod: "ADMIN_MANUAL",
          reason: "Fayda down, checked ID in person",
        },
        ip: "196.188.1.2",
      },
    ]);
  });

  it("records an unverify", async () => {
    tx.endUser.findUnique.mockResolvedValue({ isIdVerified: true });
    tx.endUser.update.mockResolvedValue({ id: "u1", isIdVerified: false });

    await verifyUser(
      makeRequest("/api/v1/admin/users/u1/verify", {
        method: "PATCH",
        body: { verified: false, reason: "Duplicate account" },
      }),
      ctx({ id: "u1" }),
    );

    expect(auditRows()).toMatchObject([
      { action: "USER_UNVERIFY", targetId: "u1", ip: null },
    ]);
  });

  it("answers 404 and records nothing when the user does not exist", async () => {
    tx.endUser.findUnique.mockResolvedValue(null);

    const res = await verifyUser(
      makeRequest("/api/v1/admin/users/nope/verify", {
        method: "PATCH",
        body: { verified: true, reason: "Checked in person" },
      }),
      ctx({ id: "nope" }),
    );

    expect(res.status).toBe(404);
    expect(auditRows()).toEqual([]);
  });

  it("records a user deletion inside the deletion transaction", async () => {
    prismaMock.endUser.findUnique.mockResolvedValue({
      id: "u1",
      role: "STUDENT",
      deletedAt: null,
    });
    tx.endUser.findUnique.mockResolvedValue({ id: "u1", email: "a@aau.edu.et" });

    const res = await deleteUser(
      makeRequest("/api/v1/admin/users/u1", { method: "DELETE" }),
      ctx({ id: "u1" }),
    );

    expect(res.status).toBe(200);
    expect(tx.endUser.update).toHaveBeenCalled();
    expect(auditRows()).toMatchObject([
      {
        adminId: "admin-1",
        action: "USER_DELETE",
        targetType: "USER",
        targetId: "u1",
        before: { deletedAt: null },
      },
    ]);
    // The audit row keeps no personal data of the deleted person.
    expect(JSON.stringify(auditRows())).not.toContain("a@aau.edu.et");
  });

  it("records a platform item creation", async () => {
    tx.item.create.mockResolvedValue({
      id: "i1",
      name: "Casio fx-991",
      category: "Electronics",
      pricePerDay: 20,
      deposit: 0,
      listingStatus: "PUBLISHED",
    });

    const res = await createItem(
      makeRequest("/api/v1/admin/items", {
        method: "POST",
        body: {
          name: "Casio fx-991",
          category: "Electronics",
          pricePerDay: 20,
          campusId: "aastu",
          meetingPoint: "AASTU main gate",
        },
      }),
    );

    expect(res.status).toBe(201);
    expect(auditRows()).toMatchObject([
      {
        action: "ITEM_CREATE",
        targetType: "ITEM",
        targetId: "i1",
        after: { name: "Casio fx-991", pricePerDay: 20 },
      },
    ]);
  });

  it("records an item removal with the listing status it had", async () => {
    prismaMock.item.findUnique.mockResolvedValue({ id: "i1", listingStatus: "PAUSED" });

    const res = await removeItem(
      makeRequest("/api/v1/admin/items/i1", { method: "DELETE" }),
      ctx({ id: "i1" }),
    );

    expect(res.status).toBe(200);
    expect(tx.item.update).toHaveBeenCalled();
    expect(auditRows()).toMatchObject([
      {
        action: "ITEM_REMOVE",
        targetType: "ITEM",
        targetId: "i1",
        before: { listingStatus: "PAUSED" },
        after: { listingStatus: "REMOVED" },
      },
    ]);
  });

  it("records a rental deletion", async () => {
    prismaMock.rental.findUnique.mockResolvedValue({
      id: "r1",
      itemId: "i1",
      status: "CONFIRMED",
      deletedAt: null,
    });

    const res = await deleteRental(
      makeRequest("/api/v1/rentals/r1", { method: "DELETE" }),
      ctx({ id: "r1" }),
    );

    expect(res.status).toBe(200);
    expect(tx.rental.update).toHaveBeenCalled();
    expect(tx.item.update).not.toHaveBeenCalled();
    expect(auditRows()).toMatchObject([
      {
        action: "RENTAL_DELETE",
        targetType: "RENTAL",
        targetId: "r1",
        before: { status: "CONFIRMED", deletedAt: null },
      },
    ]);
  });

  it("makes no change outside the transaction", async () => {
    tx.endUser.findUnique.mockResolvedValue({ isIdVerified: false });
    tx.endUser.update.mockResolvedValue({ id: "u1", isIdVerified: true });
    prismaMock.item.findUnique.mockResolvedValue({ id: "i1", listingStatus: "PUBLISHED" });

    await verifyUser(
      makeRequest("/api/v1/admin/users/u1/verify", {
        method: "PATCH",
        body: { verified: true, reason: "Checked in person" },
      }),
      ctx({ id: "u1" }),
    );
    await removeItem(
      makeRequest("/api/v1/admin/items/i1", { method: "DELETE" }),
      ctx({ id: "i1" }),
    );

    expect(prismaMock.endUser.update).not.toHaveBeenCalled();
    expect(prismaMock.item.update).not.toHaveBeenCalled();
    expect(auditRows()).toHaveLength(2);
  });

  it("lists the newest entries to admins", async () => {
    prismaMock.adminAuditLog.findMany.mockResolvedValue([
      { id: "a1", action: "USER_VERIFY", targetType: "USER", targetId: "u1" },
      { id: "a2", action: "ITEM_REMOVE", targetType: "ITEM", targetId: "gone" },
    ]);
    prismaMock.endUser.findMany.mockResolvedValue([{ id: "u1", fullName: "Abebe" }]);
    prismaMock.item.findMany.mockResolvedValue([]);

    const res = await listAudit(makeRequest("/api/v1/admin/audit"));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      entries: [
        {
          id: "a1",
          action: "USER_VERIFY",
          targetType: "USER",
          targetId: "u1",
          target: { label: "Abebe" },
        },
        { id: "a2", action: "ITEM_REMOVE", targetType: "ITEM", targetId: "gone", target: null },
      ],
      nextCursor: null,
    });
  });

  it("pages the list, newest first whatever the caller asks", async () => {
    prismaMock.adminAuditLog.findMany.mockResolvedValue(
      Array.from({ length: 21 }, (_, i) => ({ id: `a${i}`, targetType: "USER", targetId: "u1" })),
    );
    prismaMock.endUser.findMany.mockResolvedValue([]);

    const res = await listAudit(
      makeRequest("/api/v1/admin/audit", { searchParams: { cursor: "a0", sort: "createdAt:asc" } }),
    );

    const body = await res.json();
    expect(body.entries).toHaveLength(20);
    expect(body.nextCursor).toBe("a19");
    expect(prismaMock.adminAuditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 21,
        cursor: { id: "a0" },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    );
  });

  it("refuses the list to non-admins", async () => {
    vi.mocked(requireAdmin).mockRejectedValue(
      new Error("Forbidden – Admin access required"),
    );
    const res = await listAudit(makeRequest("/api/v1/admin/audit"));
    expect(res.status).toBe(403);
  });
});
