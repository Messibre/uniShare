import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({
  default: prismaMock,
}));
vi.mock("@/lib/bcrypt", () => ({
  comparePassword: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  loginEmailRateLimit: vi.fn(),
}));

import prisma from "@/lib/prisma";
import { comparePassword } from "@/lib/bcrypt";
import { POST } from "@/app/api/v1/auth/login/route";
import { loginEmailRateLimit } from "@/lib/rate-limit";
import { makeRequest } from "@/tests/test/helpers";

const mockedFindUnique = vi.mocked(prisma.endUser.findUnique);
const mockedUpdateMany = vi.mocked(prisma.refreshToken.updateMany);
const mockedCreate = vi.mocked(prisma.refreshToken.create);
const mockedCompare = vi.mocked(comparePassword);

const dbUser = {
  id: "user_1",
  fullName: "Test User",
  email: "test@example.com",
  role: "STUDENT",
  isIdVerified: true,
  passwordHash: "hashed",
};

const mockedEmailLimit = vi.mocked(loginEmailRateLimit);

describe("POST /api/auth/login", () => {
  beforeEach(() => {
    mockedEmailLimit.mockResolvedValue({ success: true, limit: 10, remaining: 9, reset: 0 });
  });

  it("returns 429 after too many attempts on one account, without checking the password", async () => {
    mockedEmailLimit.mockResolvedValue({ success: false, limit: 10, remaining: 0, reset: 0 });
    const res = await POST(
      makeRequest("/api/auth/login", {
        method: "POST",
        body: { email: "Test@Example.com", password: "guess" },
      }),
    );
    expect(res.status).toBe(429);
    expect(mockedEmailLimit).toHaveBeenCalledWith("test@example.com");
    expect(mockedCompare).not.toHaveBeenCalled();
    expect(mockedFindUnique).not.toHaveBeenCalled();
  });

  it("still runs a password check for an unknown email, so timing does not reveal it", async () => {
    mockedFindUnique.mockResolvedValue(null);
    mockedCompare.mockResolvedValue(false);
    await POST(
      makeRequest("/api/auth/login", {
        method: "POST",
        body: { email: "nobody@example.com", password: "whatever" },
      }),
    );
    expect(mockedCompare).toHaveBeenCalledWith(
      "whatever",
      expect.stringMatching(/^\$2[aby]\$10\$/),
    );
  });

  it("returns 400 on a malformed body (validation failure)", async () => {
    const req = makeRequest("/api/auth/login", {
      method: "POST",
      body: { email: "not-an-email", password: "" },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("Validation failed");
  });

  it("returns 401 when the user does not exist", async () => {
    mockedFindUnique.mockResolvedValue(null);
    const req = makeRequest("/api/auth/login", {
      method: "POST",
      body: { email: "nobody@example.com", password: "whatever" },
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Invalid email or password");
  });

  it("returns 401 for a soft-deleted user even with the right password", async () => {
    mockedFindUnique.mockResolvedValue({
      ...dbUser,
      deletedAt: new Date(),
    } as any);
    mockedCompare.mockResolvedValue(true);
    const res = await POST(
      makeRequest("/api/auth/login", {
        method: "POST",
        body: { email: dbUser.email, password: "right" },
      }),
    );
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Invalid email or password");
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("returns 401 when the password does not match", async () => {
    mockedFindUnique.mockResolvedValue(dbUser as any);
    mockedCompare.mockResolvedValue(false);
    const req = makeRequest("/api/auth/login", {
      method: "POST",
      body: { email: dbUser.email, password: "wrong" },
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("does not leak whether the email or password was wrong (same message both ways)", async () => {
    mockedFindUnique.mockResolvedValue(null);
    const noUserRes = await POST(
      makeRequest("/api/auth/login", {
        method: "POST",
        body: { email: "x@x.com", password: "x" },
      }),
    );

    mockedFindUnique.mockResolvedValue(dbUser as any);
    mockedCompare.mockResolvedValue(false);
    const wrongPassRes = await POST(
      makeRequest("/api/auth/login", {
        method: "POST",
        body: { email: dbUser.email, password: "wrong" },
      }),
    );

    const [a, b] = await Promise.all([noUserRes.json(), wrongPassRes.json()]);
    expect(a.error).toBe(b.error);
  });

  it("logs in, starts a new session without signing out other devices, and sets cookies", async () => {
    mockedFindUnique.mockResolvedValue(dbUser as any);
    mockedCompare.mockResolvedValue(true);
    mockedUpdateMany.mockResolvedValue({ count: 1 } as any);
    mockedCreate.mockResolvedValue({} as any);

    const req = makeRequest("/api/auth/login", {
      method: "POST",
      body: { email: dbUser.email, password: "correct" },
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.user).toEqual({
      id: dbUser.id,
      fullName: dbUser.fullName,
      email: dbUser.email,
      role: dbUser.role,
      isIdVerified: dbUser.isIdVerified,
    });
    expect(body.user.passwordHash).toBeUndefined();

    expect(mockedUpdateMany).not.toHaveBeenCalled();
    expect(mockedCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        EndUserId: dbUser.id,
        sessionId: expect.any(String),
        tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      }),
    });

    const setCookie = String(
      res.headers.getSetCookie
        ? res.headers.getSetCookie()
        : res.headers.get("set-cookie"),
    );
    expect(setCookie).toContain("accessToken=");
    expect(setCookie).toContain("refreshToken=");
  });

  it("returns 500 when req.json() throws (e.g. invalid JSON body)", async () => {
    const req = { json: () => Promise.reject(new Error("bad json")) } as any;
    const res = await POST(req);
    expect(res.status).toBe(500);
  });

  it("returns 500 when the database throws unexpectedly", async () => {
    mockedFindUnique.mockRejectedValue(new Error("db exploded"));
    const req = makeRequest("/api/auth/login", {
      method: "POST",
      body: { email: dbUser.email, password: "whatever" },
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
  });
});
