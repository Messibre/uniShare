import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeRequest } from "@/tests/test/helpers";
import { DEMO_READ_ONLY } from "@/lib/auth-guard";

const prismaMock = vi.hoisted(() => ({
  notification: { findMany: vi.fn(), count: vi.fn(), updateMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ default: prismaMock }));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAuth: vi.fn(),
}));

import { requireAuth } from "@/lib/auth-guard";
import { GET } from "@/app/api/v1/notifications/route";
import { POST as markRead } from "@/app/api/v1/notifications/read/route";

const user = { id: "u1", role: "STUDENT", isDemoAdmin: false };

function row(id: string) {
  return {
    id,
    type: "REQUEST_APPROVED",
    rentalId: "r1",
    readAt: null,
    createdAt: new Date("2026-12-21T10:00:00Z"),
    rental: { item: { name: "Camera" } },
  };
}

beforeEach(() => {
  vi.mocked(requireAuth).mockResolvedValue(user as any);
  prismaMock.notification.findMany.mockResolvedValue([]);
  prismaMock.notification.count.mockResolvedValue(0);
  prismaMock.notification.updateMany.mockResolvedValue({ count: 0 });
});

describe("GET /api/v1/notifications", () => {
  it("refuses a signed-out request", async () => {
    vi.mocked(requireAuth).mockRejectedValue(new Error("Unauthorized"));
    const res = await GET(makeRequest("/api/v1/notifications"));
    expect(res.status).toBe(401);
  });

  it("lists only the caller's notifications, newest first, with the unread count", async () => {
    prismaMock.notification.findMany.mockResolvedValue([row("n2"), row("n1")]);
    prismaMock.notification.count.mockResolvedValue(2);

    const res = await GET(makeRequest("/api/v1/notifications"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.notifications.map((n: { id: string }) => n.id)).toEqual(["n2", "n1"]);
    expect(body.notifications[0]).toMatchObject({ rentalId: "r1", itemName: "Camera" });
    expect(body.unread).toBe(2);
    expect(body.nextCursor).toBeNull();

    const query = prismaMock.notification.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ userId: "u1" });
    expect(query.orderBy).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
    expect(prismaMock.notification.count.mock.calls[0][0].where).toEqual({
      userId: "u1",
      readAt: null,
    });
  });

  it("pages with a cursor and says where the next page starts", async () => {
    prismaMock.notification.findMany.mockResolvedValue([row("n3"), row("n2"), row("n1")]);

    const res = await GET(
      makeRequest("/api/v1/notifications", { searchParams: { limit: "2", cursor: "n4" } }),
    );
    const body = await res.json();

    expect(body.notifications.map((n: { id: string }) => n.id)).toEqual(["n3", "n2"]);
    expect(body.nextCursor).toBe("n2");
    expect(prismaMock.notification.findMany.mock.calls[0][0]).toMatchObject({
      take: 3,
      cursor: { id: "n4" },
      skip: 1,
    });
  });

  it("lets the demo admin read", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ ...user, isDemoAdmin: true } as any);
    const res = await GET(makeRequest("/api/v1/notifications"));
    expect(res.status).toBe(200);
  });
});

describe("POST /api/v1/notifications/read", () => {
  const post = (body: unknown) =>
    markRead(makeRequest("/api/v1/notifications/read", { method: "POST", body }));

  it("marks the given notifications read, only the caller's", async () => {
    prismaMock.notification.updateMany.mockResolvedValue({ count: 2 });
    prismaMock.notification.count.mockResolvedValue(1);

    const res = await post({ ids: ["n1", "n2"] });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ updated: 2, unread: 1 });
    const { where, data } = prismaMock.notification.updateMany.mock.calls[0][0];
    expect(where).toEqual({ userId: "u1", readAt: null, id: { in: ["n1", "n2"] } });
    expect(data.readAt).toBeInstanceOf(Date);
  });

  it("marks all of the caller's notifications read", async () => {
    await post({ all: true });
    expect(prismaMock.notification.updateMany.mock.calls[0][0].where).toEqual({
      userId: "u1",
      readAt: null,
    });
  });

  it.each([[{}], [{ ids: [] }], [{ all: false }], [{ ids: "n1" }]])(
    "refuses a body that names nothing to mark: %j",
    async (body) => {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(prismaMock.notification.updateMany).not.toHaveBeenCalled();
    },
  );

  it("refuses the demo admin", async () => {
    vi.mocked(requireAuth).mockRejectedValue(new Error(DEMO_READ_ONLY));
    const res = await post({ all: true });
    expect(res.status).toBe(403);
  });
});
