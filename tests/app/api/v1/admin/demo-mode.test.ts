import { describe, it, expect, vi, beforeEach } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import prismaMock from "@/tests/lib/__mocks__/prisma";
import { makeRequest, ctx } from "@/tests/test/helpers";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));
vi.mock("@/lib/auth", () => ({ verifyAccessToken: vi.fn() }));

import { verifyAccessToken } from "@/lib/auth";
import { GET as getStats } from "@/app/api/v1/admin/route";
import { POST as markNotificationsRead } from "@/app/api/v1/notifications/read/route";

const MUTATING = ["POST", "PUT", "PATCH", "DELETE"] as const;
type Handler = (req: unknown, context: unknown) => Promise<Response>;

// Every route file under app/api/v1/admin, so a new mutation route is covered
// without anyone remembering to add it here.
function adminRouteFiles(dir = path.resolve("app/api/v1/admin")): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return adminRouteFiles(full);
    return entry.name === "route.ts" ? [full] : [];
  });
}

// Signed-in write routes outside app/api/v1/admin. The demo login must not
// change its own account (a visitor could lock everyone else out), create
// listings or bookings, or use the admin branches of these routes.
const SIGNED_IN_ELSEWHERE = [
  "auth/me",
  "auth/password",
  "items",
  "items/[id]",
  "rentals",
  "rentals/[id]",
  "rentals/[id]/status",
  "payments/initialize",
  "payouts/account",
].map((route) => path.resolve(`app/api/v1/${route}/route.ts`));

async function adminMutations() {
  const found: { name: string; handler: Handler }[] = [];
  for (const file of [...adminRouteFiles(), ...SIGNED_IN_ELSEWHERE]) {
    const mod = (await import(file)) as Record<string, Handler | undefined>;
    for (const method of MUTATING) {
      const handler = mod[method];
      if (handler) {
        found.push({
          name: `${method} ${path.relative("app/api/v1", file)}`,
          handler,
        });
      }
    }
  }
  return found;
}

const demoAdmin = {
  id: "demo-admin",
  fullName: "Demo Admin",
  email: "demo@unishare.test",
  role: "ADMIN",
  isIdVerified: true,
  isDemoAdmin: true,
  createdAt: new Date(),
  deletedAt: null,
};

function signInAs(user: typeof demoAdmin) {
  vi.mocked(verifyAccessToken).mockReturnValue({
    userId: user.id,
    role: user.role,
  } as any);
  prismaMock.endUser.findUnique.mockResolvedValue(user);
}

function writesMade() {
  const writes = new Set([
    "create",
    "update",
    "updateMany",
    "upsert",
    "delete",
    "deleteMany",
  ]);
  const calls: string[] = [];
  if (prismaMock.$transaction.mock.calls.length) calls.push("$transaction");
  for (const [model, methods] of Object.entries(prismaMock)) {
    if (typeof methods === "function") continue;
    for (const [name, fn] of Object.entries(methods)) {
      if (writes.has(name) && fn.mock.calls.length) {
        calls.push(`${model}.${name}`);
      }
    }
  }
  return calls;
}

describe("read-only demo admin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("finds the admin mutation routes", async () => {
    expect((await adminMutations()).length).toBeGreaterThanOrEqual(5);
  });

  it("every admin mutation answers 403 and changes nothing", async () => {
    signInAs(demoAdmin);
    for (const { name, handler } of await adminMutations()) {
      const req = makeRequest("/api/v1/admin/x", {
        method: name.split(" ")[0],
        cookies: { accessToken: "demo" },
        body: { verified: true },
      });
      const res = await handler(req, ctx({ id: "target-1" }));
      expect(res.status, name).toBe(403);
      expect(await res.json(), name).toEqual({
        error: "Demo mode: read-only",
      });
    }
    expect(writesMade()).toEqual([]);
  });

  it("a real admin is not stopped by demo mode", async () => {
    signInAs({ ...demoAdmin, isDemoAdmin: false });
    for (const { name, handler } of await adminMutations()) {
      const req = makeRequest("/api/v1/admin/x", {
        method: name.split(" ")[0],
        cookies: { accessToken: "real" },
        body: { verified: true },
      });
      const res = await handler(req, ctx({ id: "target-1" }));
      const body = await res.json().catch(() => ({}));
      expect(body.error, name).not.toBe("Demo mode: read-only");
    }
  });

  it("the demo admin can mark their own notifications read, and nothing else changes", async () => {
    signInAs(demoAdmin);
    prismaMock.notification.updateMany.mockResolvedValue({ count: 3 });
    prismaMock.notification.count.mockResolvedValue(0);
    const res = await markNotificationsRead(
      makeRequest("/api/v1/notifications/read", {
        method: "POST",
        cookies: { accessToken: "demo" },
        body: { all: true },
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ updated: 3, unread: 0 });
    expect(prismaMock.notification.updateMany.mock.calls[0][0].where).toEqual({
      userId: "demo-admin",
      readAt: null,
    });
    expect(writesMade()).toEqual(["notification.updateMany"]);
  });

  it("only the mark-read route lets the demo admin write", () => {
    const routes = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return routes(full);
        return entry.name === "route.ts" ? [full] : [];
      });
    const exempt = routes(path.resolve("app"))
      .filter((file) => readFileSync(file, "utf8").includes("demoWrite"))
      .map((file) => path.relative("app", file).split(path.sep).join("/"));
    expect(exempt).toEqual(["api/v1/notifications/read/route.ts"]);
  });

  it("the demo admin can still read the dashboard and is told it is read-only", async () => {
    signInAs(demoAdmin);
    prismaMock.endUser.count.mockResolvedValue(3);
    prismaMock.rental.count.mockResolvedValue(2);
    prismaMock.item.count.mockResolvedValue(1);
    const res = await getStats(
      makeRequest("/api/v1/admin", { cookies: { accessToken: "demo" } }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).readOnly).toBe(true);
  });
});
