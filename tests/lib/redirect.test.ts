import { describe, it, expect } from "vitest";
import { safeRedirectPath } from "@/lib/utils/redirect";

const FALLBACK = "/dashboard";

describe("safeRedirectPath()", () => {
  it("keeps a path on this site, with its query and hash", () => {
    expect(safeRedirectPath("/rentals/r1?tab=pay#top", FALLBACK)).toBe(
      "/rentals/r1?tab=pay#top",
    );
  });

  it("falls back when there is no redirect", () => {
    expect(safeRedirectPath(null, FALLBACK)).toBe(FALLBACK);
    expect(safeRedirectPath("", FALLBACK)).toBe(FALLBACK);
  });

  it.each([
    "https://evil.example/login",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/\t/evil.example",
    "javascript:alert(1)",
    "items",
  ])("refuses %j", (value) => {
    expect(safeRedirectPath(value, FALLBACK)).toBe(FALLBACK);
  });
});
