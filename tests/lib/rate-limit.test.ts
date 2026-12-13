import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";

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
