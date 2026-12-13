import { describe, it, expect, vi, beforeEach } from "vitest";
import { createHash } from "node:crypto";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({
  default: prismaMock,
}));
vi.mock("@/lib/auth", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, verifyRefreshToken: vi.fn() };
});

import prisma from "@/lib/prisma";
import { verifyRefreshToken } from "@/lib/auth";
import { POST } from "@/app/api/v1/auth/refresh/route";
import { makeRequest } from "@/tests/test/helpers";

const mockedVerify = vi.mocked(verifyRefreshToken);
const mockedFindUnique = vi.mocked(prisma.refreshToken.findUnique);
const mockedUpdateMany = vi.mocked(prisma.refreshToken.updateMany);
const mockedCreate = vi.mocked(prisma.refreshToken.create);
const mockedCount = vi.mocked(prisma.refreshToken.count);

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

const storedToken = {
  id: "rt_row_1",
  tokenHash: sha256("rt_123"),
  sessionId: "session_1",
  EndUserId: "user_1",
  revoked: false,
  rotatedAt: null as Date | null,
  expiresAt: new Date(Date.now() + 1000 * 60 * 60),
  EndUser: { id: "user_1", role: "STUDENT", deletedAt: null },
};

const refresh = () =>
  POST(
    makeRequest("/api/auth/refresh", {
      method: "POST",
      cookies: { refreshToken: "rt_123" },
    }),
  );

beforeEach(() => {
  vi.mocked(prisma.$transaction).mockImplementation(((fn: any) =>
    fn(prisma)) as any);
  mockedUpdateMany.mockResolvedValue({ count: 1 } as any);
  mockedCreate.mockResolvedValue({} as any);
  mockedCount.mockResolvedValue(1);
});

describe("POST /api/auth/refresh", () => {
  it("returns 401 when there is no refreshToken cookie", async () => {
    const req = makeRequest("/api/auth/refresh", { method: "POST" });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 401 when the refresh token fails JWT verification", async () => {
    mockedVerify.mockImplementation(() => {
      throw new Error("invalid");
    });
    const req = makeRequest("/api/auth/refresh", {
      method: "POST",
      cookies: { refreshToken: "bad" },
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Invalid or expired refresh token");
  });

  it("returns 401 when the token isn't found in the database", async () => {
    mockedVerify.mockReturnValue({ userId: "user_1", role: "STUDENT" });
    mockedFindUnique.mockResolvedValue(null);
    const req = makeRequest("/api/auth/refresh", {
      method: "POST",
      cookies: { refreshToken: "rt_123" },
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Refresh token revoked");
  });

  it("returns 401 and issues no token when the user was soft-deleted", async () => {
    mockedVerify.mockReturnValue({ userId: "user_1", role: "STUDENT" });
    mockedFindUnique.mockResolvedValue({
      ...storedToken,
      EndUser: { ...storedToken.EndUser, deletedAt: new Date() },
    } as any);
    const res = await POST(
      makeRequest("/api/auth/refresh", {
        method: "POST",
        cookies: { refreshToken: "rt_123" },
      }),
    );
    expect(res.status).toBe(401);
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("looks the token up by its hash, never the raw token", async () => {
    mockedVerify.mockReturnValue({ userId: "user_1", role: "STUDENT" });
    mockedFindUnique.mockResolvedValue(storedToken as any);
    await refresh();
    const where = mockedFindUnique.mock.calls[0][0].where;
    expect(where).toEqual({ tokenHash: sha256("rt_123") });
    const created = mockedCreate.mock.calls[0][0].data as any;
    expect(created).not.toHaveProperty("token");
    expect(created.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns 401 for a token revoked by logout", async () => {
    mockedVerify.mockReturnValue({ userId: "user_1", role: "STUDENT" });
    mockedFindUnique.mockResolvedValue({
      ...storedToken,
      revoked: true,
    } as any);
    mockedCount.mockResolvedValue(0);
    const res = await refresh();
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Refresh token revoked");
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("treats an old rotated token as theft and revokes the whole session", async () => {
    mockedVerify.mockReturnValue({ userId: "user_1", role: "STUDENT" });
    mockedFindUnique.mockResolvedValue({
      ...storedToken,
      revoked: true,
      rotatedAt: new Date(Date.now() - 5 * 60 * 1000),
    } as any);
    const res = await refresh();
    expect(res.status).toBe(401);
    expect(mockedUpdateMany).toHaveBeenCalledWith({
      where: { sessionId: "session_1", revoked: false },
      data: { revoked: true },
    });
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("gives a second tab a fresh token when its token was rotated seconds ago", async () => {
    mockedVerify.mockReturnValue({ userId: "user_1", role: "STUDENT" });
    mockedFindUnique.mockResolvedValue({
      ...storedToken,
      revoked: true,
      rotatedAt: new Date(Date.now() - 2000),
    } as any);
    const res = await refresh();
    expect(res.status).toBe(200);
    expect(mockedCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ sessionId: "session_1" }),
    });
    expect(mockedUpdateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ where: { sessionId: "session_1", revoked: false } }),
    );
  });

  it("does not reissue a recently rotated token once the session was logged out", async () => {
    mockedVerify.mockReturnValue({ userId: "user_1", role: "STUDENT" });
    mockedFindUnique.mockResolvedValue({
      ...storedToken,
      revoked: true,
      rotatedAt: new Date(Date.now() - 2000),
    } as any);
    mockedCount.mockResolvedValue(0);
    const res = await refresh();
    expect(res.status).toBe(401);
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("returns 401 when the stored token has expired", async () => {
    mockedVerify.mockReturnValue({ userId: "user_1", role: "STUDENT" });
    mockedFindUnique.mockResolvedValue({
      ...storedToken,
      expiresAt: new Date(Date.now() - 1000),
    } as any);
    const req = makeRequest("/api/auth/refresh", {
      method: "POST",
      cookies: { refreshToken: "rt_123" },
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Refresh token expired");
  });

  it("rotates the refresh token and sets new cookies on success", async () => {
    mockedVerify.mockReturnValue({ userId: "user_1", role: "STUDENT" });
    mockedFindUnique.mockResolvedValue(storedToken as any);
    mockedUpdateMany.mockResolvedValue({ count: 1 } as any);
    mockedCreate.mockResolvedValue({} as any);

    const req = makeRequest("/api/auth/refresh", {
      method: "POST",
      cookies: { refreshToken: "rt_123" },
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    // Only this token is rotated; the user's other sessions stay signed in.
    expect(mockedUpdateMany).toHaveBeenCalledWith({
      where: { id: "rt_row_1", revoked: false },
      data: { revoked: true, rotatedAt: expect.any(Date) },
    });
    expect(mockedUpdateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ EndUserId: "user_1" }) }),
    );
    expect(mockedCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ sessionId: "session_1", EndUserId: "user_1" }),
    });

    const setCookie = String(
      res.headers.getSetCookie
        ? res.headers.getSetCookie()
        : res.headers.get("set-cookie"),
    );
    expect(setCookie).toContain("accessToken=");
    expect(setCookie).toContain("refreshToken=");
  });

  it("returns 500 on unexpected database errors", async () => {
    mockedVerify.mockReturnValue({ userId: "user_1", role: "STUDENT" });
    mockedFindUnique.mockRejectedValue(new Error("db down"));
    const req = makeRequest("/api/auth/refresh", {
      method: "POST",
      cookies: { refreshToken: "rt_123" },
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
  });
});
