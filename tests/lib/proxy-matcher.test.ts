import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/auth-edge", () => ({ verifyAccessTokenEdge: vi.fn() }));

import { config } from "@/proxy";

// The first matcher entry is a single regex-style path; Next anchors it.
const runsOn = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);

describe("proxy matcher", () => {
  it("does not run on the Sentry tunnel, so browser error reports reach Sentry", () => {
    expect(runsOn("/monitoring")).toBe(false);
  });

  it("still runs on pages and API routes", () => {
    expect(runsOn("/dashboard")).toBe(true);
    expect(runsOn("/api/v1/rentals")).toBe(true);
    expect(runsOn("/monitoring-settings")).toBe(true);
  });
});
