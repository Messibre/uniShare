import { beforeAll, describe, it, expect, vi } from "vitest";
import { readdirSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { DynamicServerError } from "next/dist/client/components/hooks-server-context";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));

import { logger } from "@/lib/logger";

type Handler = (req: unknown, context: unknown) => Promise<Response>;

function adminRouteFiles(dir = path.resolve("app/api/v1/admin")): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return adminRouteFiles(full);
    return entry.name === "route.ts" ? [full] : [];
  });
}

async function adminGetRoutes() {
  const found: { name: string; handler: Handler }[] = [];
  for (const file of adminRouteFiles()) {
    const mod = (await import(file)) as Record<string, Handler | undefined>;
    if (mod.GET) {
      found.push({ name: path.relative("app/api/v1", file), handler: mod.GET });
    }
  }
  return found;
}

// What `next build` does when a route reads request.cookies while it tries to
// prerender: the read throws, and Next expects the error back to mark the
// route dynamic.
function prerenderInterrupted() {
  const error = new Error(
    "Route /api/v1/admin needs to bail out of prerendering at this point because it used request.cookies.",
  );
  (error as Error & { digest: string }).digest = "NEXT_PRERENDER_INTERRUPTED";
  return error;
}

function requestWhoseCookiesThrow(signal: Error) {
  const req = new NextRequest("http://localhost:3000/api/v1/admin");
  Object.defineProperty(req, "cookies", {
    get() {
      throw signal;
    },
  });
  return req;
}

describe("admin GET routes during prerendering", () => {
  let routes: Awaited<ReturnType<typeof adminGetRoutes>>;
  // Importing every route is slow on a cold transform cache.
  beforeAll(async () => {
    routes = await adminGetRoutes();
  }, 60_000);

  it.each([
    ["a dynamic-usage signal", () => new DynamicServerError("request.cookies")],
    ["a prerender-interrupted signal", prerenderInterrupted],
  ])("hand %s back to Next instead of logging it as a 500", async (_label, make) => {
    expect(routes.length).toBeGreaterThan(0);
    const logged = vi.spyOn(logger, "error");

    for (const { name, handler } of routes) {
      const signal = make();
      await expect(
        handler(requestWhoseCookiesThrow(signal), { params: Promise.resolve({}) }),
        name,
      ).rejects.toBe(signal);
    }
    expect(logged).not.toHaveBeenCalled();
  });
});
