import { readdirSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-edge", () => ({
  verifyAccessTokenEdge: vi.fn(async (token: string) => {
    if (token !== "good") throw new Error("expired");
    return { userId: "u1", role: "STUDENT" };
  }),
}));

import { proxy } from "@/proxy";

// Everything a visitor can open without an account.
const OPEN = [
  "/",
  "/about",
  "/privacy",
  "/terms",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password/x",
  "/items",
  "/items/x",
];

/** Every page in app/, as the address a visitor would use. */
function pages(dir: string, path = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      const name = entry.name;
      if (name === "api") return [];
      if (name.startsWith("(")) return pages(join(dir, name), path);
      return pages(join(dir, name), `${path}/${name.startsWith("[") ? "x" : name}`);
    }
    return entry.name === "page.tsx" ? [path || "/"] : [];
  });
}

const visit = async (path: string) =>
  (await proxy(new NextRequest(`http://localhost:3000${path}`))).headers.get("location");

describe("proxy: pages without a session", () => {
  it.each(pages("app"))("%s", async (path) => {
    const location = await visit(path);
    if (OPEN.includes(path)) expect(location).toBeNull();
    else expect(location).toContain("/login?redirect=");
  });

  it("lets a wrong address reach the 404 page", async () => {
    expect(await visit("/no-such-page")).toBeNull();
  });

  it("does not let an encoded address skip the sign-in", async () => {
    expect(await visit("/%64ashboard")).toContain("/login");
    expect(await visit("/%")).toContain("/login");
  });

  it("sends signed-in visitors from the landing page to their dashboard", async () => {
    const open = async (cookie: string) =>
      (
        await proxy(new NextRequest("http://localhost:3000/", { headers: { cookie } }))
      ).headers.get("location");
    expect(await open("accessToken=good")).toBe("http://localhost:3000/dashboard");
    expect(await open("accessToken=old")).toBeNull();
  });

  it("brings the visitor back to the same view, query included", async () => {
    const location = new URL((await visit("/rentals/r1?payment=success"))!);
    expect(location.searchParams.get("redirect")).toBe("/rentals/r1?payment=success");
  });
});
