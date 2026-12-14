import { describe, it, expect, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

const fromIp = (ip: string) =>
  new NextRequest("http://localhost/api/v1/items", {
    headers: { "x-forwarded-for": ip },
  });

describe("rateLimit()", () => {
  it("refuses an IP once it passes 100 requests in the window", async () => {
    const ip = "203.0.113.7";
    for (let i = 0; i < 100; i++) {
      expect((await rateLimit(fromIp(ip))).success).toBe(true);
    }
    expect((await rateLimit(fromIp(ip))).success).toBe(false);
  });

  it("counts each IP separately", async () => {
    expect((await rateLimit(fromIp("203.0.113.8"))).success).toBe(true);
  });
});

describe("authRateLimit()", () => {
  it("refuses an IP after 10 auth attempts in the window", async () => {
    const { authRateLimit } = await import("@/lib/rate-limit");
    const ip = "203.0.113.9";
    for (let i = 0; i < 10; i++) {
      expect((await authRateLimit(fromIp(ip))).success).toBe(true);
    }
    expect((await authRateLimit(fromIp(ip))).success).toBe(false);
  });
});

describe("uploadRateLimit()", () => {
  it("refuses a user after 20 uploads in an hour, per user", async () => {
    const { uploadRateLimit } = await import("@/lib/rate-limit");
    for (let i = 0; i < 20; i++) {
      expect((await uploadRateLimit("user_a")).success).toBe(true);
    }
    expect((await uploadRateLimit("user_a")).success).toBe(false);
    expect((await uploadRateLimit("user_b")).success).toBe(true);
  });
});

describe("getClientIp()", () => {
  const req = (headers: Record<string, string>) =>
    new NextRequest("http://localhost/api", { headers });

  afterEach(() => vi.unstubAllEnvs());

  it("on Vercel, uses the address the platform sets and ignores a spoofed x-forwarded-for", () => {
    vi.stubEnv("VERCEL", "1");
    expect(
      getClientIp(req({ "x-forwarded-for": "6.6.6.6", "x-real-ip": "203.0.113.7" })),
    ).toBe("203.0.113.7");
  });

  it("on Vercel without the platform header, does not fall back to x-forwarded-for", () => {
    vi.stubEnv("VERCEL", "1");
    expect(getClientIp(req({ "x-forwarded-for": "6.6.6.6" }))).toBe("anonymous");
  });

  it("elsewhere, reads the first x-forwarded-for hop", () => {
    vi.stubEnv("VERCEL", "");
    expect(getClientIp(req({ "x-forwarded-for": "198.51.100.2, 10.0.0.1" }))).toBe(
      "198.51.100.2",
    );
  });
});
