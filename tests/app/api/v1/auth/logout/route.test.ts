import { describe, it, expect, vi } from "vitest";
import { createHash } from "node:crypto";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({
  default: prismaMock,
}));
import prisma from "@/lib/prisma";
import { POST } from "@/app/api/v1/auth/logout/route";
import { makeRequest } from "@/tests/test/helpers";

const mockedUpdateMany = vi.mocked(prisma.refreshToken.updateMany);
const mockedFindUnique = vi.mocked(prisma.refreshToken.findUnique);

describe("POST /api/auth/logout", () => {
  it("revokes this device's session, not the user's other sessions", async () => {
    mockedFindUnique.mockResolvedValue({ sessionId: "session_1" } as any);
    mockedUpdateMany.mockResolvedValue({ count: 1 } as any);
    const req = makeRequest("/api/auth/logout", {
      method: "POST",
      cookies: { refreshToken: "rt_123" },
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mockedFindUnique).toHaveBeenCalledWith({
      where: { tokenHash: createHash("sha256").update("rt_123").digest("hex") },
      select: { sessionId: true },
    });
    expect(mockedUpdateMany).toHaveBeenCalledWith({
      where: { sessionId: "session_1", revoked: false },
      data: { revoked: true },
    });
  });

  it("succeeds even when no refreshToken cookie is present", async () => {
    const req = makeRequest("/api/auth/logout", { method: "POST" });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mockedUpdateMany).not.toHaveBeenCalled();
  });

  it("clears both auth cookies", async () => {
    const req = makeRequest("/api/auth/logout", { method: "POST" });
    const res = await POST(req);

    const setCookie = String(
      res.headers.getSetCookie
        ? res.headers.getSetCookie()
        : res.headers.get("set-cookie"),
    );
    expect(setCookie).toMatch(/accessToken=;/);
    expect(setCookie).toMatch(/refreshToken=;/);
  });

  it("returns 500 when revocation throws unexpectedly", async () => {
    mockedFindUnique.mockResolvedValue({ sessionId: "session_1" } as any);
    mockedUpdateMany.mockRejectedValue(new Error("db down"));
    const req = makeRequest("/api/auth/logout", {
      method: "POST",
      cookies: { refreshToken: "rt_123" },
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
  });
});
