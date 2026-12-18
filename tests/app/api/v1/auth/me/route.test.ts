import { describe, it, expect, vi } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({
  default: prismaMock,
}));

vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAuth: vi.fn(),
}));
vi.mock("@/lib/auth", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, verifyAccessToken: vi.fn() };
});

vi.mock("@/lib/account-deletion", () => ({
  deleteAccount: vi.fn().mockResolvedValue(true),
}));
import { deleteAccount } from "@/lib/account-deletion";
import prisma from "@/lib/prisma";
import { verifyAccessToken } from "@/lib/auth";
import { requireAuth } from "@/lib/auth-guard";
import { GET, PATCH, DELETE } from "@/app/api/v1/auth/me/route";
import { makeRequest } from "@/tests/test/helpers";

const mockedVerify = vi.mocked(verifyAccessToken);
const mockedFindUnique = vi.mocked(prisma.endUser.findUnique);

const dbUser = {
  id: "user_1",
  fullName: "Test User",
  email: "test@example.com",
  phone: "0911111111",
  role: "STUDENT",
  isIdVerified: true,
  campusId: "aastu",
};

describe("GET /api/auth/me", () => {
  it("returns 401 when no accessToken cookie is present", async () => {
    const req = makeRequest("/api/auth/me");
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("returns 401 when the access token is invalid", async () => {
    mockedVerify.mockImplementation(() => {
      throw new Error("bad token");
    });
    const req = makeRequest("/api/auth/me", {
      cookies: { accessToken: "bad" },
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Invalid access token");
  });

  it("returns 404 when the token is valid but the user no longer exists", async () => {
    mockedVerify.mockReturnValue({ userId: "ghost", role: "STUDENT" });
    mockedFindUnique.mockResolvedValue(null);
    const req = makeRequest("/api/auth/me", {
      cookies: { accessToken: "good" },
    });
    const res = await GET(req);
    expect(res.status).toBe(404);
  });

  it("returns 404 and no profile when the user was soft-deleted", async () => {
    mockedVerify.mockReturnValue({ userId: dbUser.id, role: dbUser.role });
    mockedFindUnique.mockResolvedValue({
      ...dbUser,
      deletedAt: new Date(),
    } as any);
    const res = await GET(
      makeRequest("/api/auth/me", { cookies: { accessToken: "good" } }),
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.user).toBeUndefined();
  });

  it("returns the user profile on success", async () => {
    mockedVerify.mockReturnValue({ userId: dbUser.id, role: dbUser.role });
    mockedFindUnique.mockResolvedValue(dbUser as any);
    const req = makeRequest("/api/auth/me", {
      cookies: { accessToken: "good" },
    });
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user).toEqual(dbUser);
  });

  it("returns 500 when the database throws unexpectedly", async () => {
    mockedVerify.mockReturnValue({ userId: dbUser.id, role: dbUser.role });
    mockedFindUnique.mockRejectedValue(new Error("db down"));
    const req = makeRequest("/api/auth/me", {
      cookies: { accessToken: "good" },
    });
    const res = await GET(req);
    expect(res.status).toBe(500);
  });
});

describe("PATCH /api/auth/me", () => {
  const mockUser = {
    id: "u1",
    fullName: "Old Name",
    email: "old@example.com",
    phone: "+251900000000",
    role: "STUDENT",
    isIdVerified: true,
    createdAt: new Date(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates user profile successfully", async () => {
    (requireAuth as any).mockResolvedValue(mockUser);
    prismaMock.endUser.findUnique.mockResolvedValue(null); // no email conflict
    prismaMock.endUser.update.mockResolvedValue({
      ...mockUser,
      fullName: "New Name",
    });

    const req = makeRequest("/api/auth/me", {
      method: "PATCH",
      body: { fullName: "New Name" },
    });

    const res = await PATCH(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.user.fullName).toBe("New Name");
    expect(prismaMock.endUser.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { fullName: "New Name" },
      select: expect.any(Object),
    });
  });

  it("stores an updated phone in +251 form", async () => {
    (requireAuth as any).mockResolvedValue(mockUser);
    prismaMock.endUser.update.mockResolvedValue(mockUser);

    const req = makeRequest("/api/auth/me", {
      method: "PATCH",
      body: { phone: "0711223344" },
    });

    const res = await PATCH(req);
    expect(res.status).toBe(200);
    expect(prismaMock.endUser.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { phone: "+251711223344" } }),
    );
  });

  it("clears the phone when it is sent empty", async () => {
    (requireAuth as any).mockResolvedValue(mockUser);
    prismaMock.endUser.update.mockResolvedValue({ ...mockUser, phone: null });

    const req = makeRequest("/api/auth/me", {
      method: "PATCH",
      body: { phone: "" },
    });

    await PATCH(req);
    expect(prismaMock.endUser.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { phone: null } }),
    );
  });

  it("rejects a phone that is not Ethiopian", async () => {
    (requireAuth as any).mockResolvedValue(mockUser);

    const req = makeRequest("/api/auth/me", {
      method: "PATCH",
      body: { phone: "+1 415 555 0100" },
    });

    const res = await PATCH(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.details.fieldErrors.phone).toEqual([
      "Enter an Ethiopian phone number, like 0911223344 or +251911223344",
    ]);
    expect(prismaMock.endUser.update).not.toHaveBeenCalled();
  });

  it("stores a campus from the list", async () => {
    (requireAuth as any).mockResolvedValue(mockUser);
    prismaMock.endUser.update.mockResolvedValue({ ...mockUser, campusId: "aastu" });

    const res = await PATCH(
      makeRequest("/api/auth/me", { method: "PATCH", body: { campusId: "aastu" } }),
    );

    expect(res.status).toBe(200);
    expect(prismaMock.endUser.update.mock.calls[0][0].data).toEqual({
      campusId: "aastu",
    });
    expect((await res.json()).user.campusId).toBe("aastu");
  });

  it("clears the campus when it is sent as null", async () => {
    (requireAuth as any).mockResolvedValue(mockUser);
    prismaMock.endUser.update.mockResolvedValue({ ...mockUser, campusId: null });

    await PATCH(
      makeRequest("/api/auth/me", { method: "PATCH", body: { campusId: null } }),
    );

    expect(prismaMock.endUser.update.mock.calls[0][0].data).toEqual({
      campusId: null,
    });
  });

  it("rejects a campus that is not on the list", async () => {
    (requireAuth as any).mockResolvedValue(mockUser);

    const res = await PATCH(
      makeRequest("/api/auth/me", { method: "PATCH", body: { campusId: "nowhere" } }),
    );

    expect(res.status).toBe(400);
    expect(prismaMock.endUser.update).not.toHaveBeenCalled();
  });

  it("returns 409 if email is taken", async () => {
    (requireAuth as any).mockResolvedValue(mockUser);
    prismaMock.endUser.findUnique.mockResolvedValue({
      id: "other",
      email: "taken@example.com",
    });

    const req = makeRequest("/api/auth/me", {
      method: "PATCH",
      body: { email: "taken@example.com" },
    });

    const res = await PATCH(req);
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toContain("Email already in use");
  });

  it("returns 401 if not authenticated", async () => {
    (requireAuth as any).mockRejectedValue(new Error("Unauthorized"));

    const req = makeRequest("/api/auth/me", {
      method: "PATCH",
      body: { fullName: "New Name" },
    });

    const res = await PATCH(req);
    expect(res.status).toBe(401);
  });
});

describe("DELETE /api/auth/me", () => {
  const mockUser = { id: "u1", email: "test@example.com" };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("soft deletes account and revokes tokens", async () => {
    (requireAuth as any).mockResolvedValue(mockUser);
    prismaMock.endUser.update.mockResolvedValue({});
    prismaMock.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    const req = makeRequest("/api/auth/me", { method: "DELETE" });

    const res = await DELETE(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.message).toContain("deleted");

    expect(deleteAccount).toHaveBeenCalledWith("u1");
  });

  it("returns 401 if not authenticated", async () => {
    (requireAuth as any).mockRejectedValue(new Error("Unauthorized"));

    const req = makeRequest("/api/auth/me", { method: "DELETE" });

    const res = await DELETE(req);
    expect(res.status).toBe(401);
  });
});
