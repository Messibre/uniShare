import { describe, it, expect, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { isCrossSiteMutation } from "@/lib/origin-check";

const req = (method: string, headers: Record<string, string> = {}) =>
  new NextRequest("https://unishare.example/api/v1/rentals", { method, headers });

afterEach(() => vi.unstubAllEnvs());

describe("isCrossSiteMutation()", () => {
  it("refuses a POST from another site", () => {
    expect(isCrossSiteMutation(req("POST", { origin: "https://evil.example" }))).toBe(true);
    expect(isCrossSiteMutation(req("DELETE", { "sec-fetch-site": "cross-site" }))).toBe(true);
  });

  it("allows the app's own origin", () => {
    expect(isCrossSiteMutation(req("PATCH", { origin: "https://unishare.example" }))).toBe(false);
  });

  it("allows the configured public URL, for a proxied deployment", () => {
    vi.stubEnv("APP_BASE_URL", "https://unishare-psi.vercel.app");
    expect(
      isCrossSiteMutation(req("POST", { origin: "https://unishare-psi.vercel.app" })),
    ).toBe(false);
  });

  it("allows reads and calls without an Origin, such as server-to-server webhooks", () => {
    expect(isCrossSiteMutation(req("GET", { origin: "https://evil.example" }))).toBe(false);
    expect(isCrossSiteMutation(req("POST"))).toBe(false);
  });

  it("refuses an unparseable Origin", () => {
    expect(isCrossSiteMutation(req("POST", { origin: "null" }))).toBe(true);
  });
});
