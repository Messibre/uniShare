import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// The real lifecycle code runs against an in-memory database. The rules
// themselves are covered in tests/lib/rentals; this checks the HTTP layer.
vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("@/tests/lib/rentals/fake-instance");
  return { default: fake.db };
});

vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAuth: vi.fn(),
}));

import { fake } from "@/tests/lib/rentals/fake-instance";
import { requireAuth } from "@/lib/auth-guard";
import { PATCH } from "@/app/api/v1/rentals/[id]/status/route";
import { makeRequest, ctx } from "@/tests/test/helpers";

const NOW = new Date("2026-12-18T09:00:00Z");
const mockedRequireAuth = vi.mocked(requireAuth);

function signIn(id: string, role = "STUDENT") {
  mockedRequireAuth.mockResolvedValue({ id, role } as any);
}

function patch(body: unknown, id = "rental_1") {
  return PATCH(
    makeRequest(`/api/v1/rentals/${id}/status`, { method: "PATCH", body }),
    ctx({ id }),
  );
}

function seed(overrides: Record<string, any> = {}) {
  fake.state.rentals.push({
    id: "rental_1",
    itemId: "item_1",
    renterId: "renter_1",
    ownerId: "owner_1",
    status: "REQUESTED",
    startDate: new Date("2026-12-20T00:00:00Z"),
    endDate: new Date("2026-12-22T00:00:00Z"),
    createdAt: new Date(NOW.getTime() - 3600_000),
    holdExpiresAt: null,
    returnedAt: null,
    deletedAt: null,
    payments: [],
    ...overrides,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  fake.reset();
  fake.state.items.push({ id: "item_1", listingStatus: "PUBLISHED", ownerType: "USER" });
});
afterEach(() => vi.useRealTimers());

describe("PATCH /api/v1/rentals/[id]/status", () => {
  it("returns 401 when unauthenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new Error("Unauthorized"));
    expect((await patch({ status: "DECLINED" })).status).toBe(401);
  });

  it("returns 400 for a status nobody can ask for, such as CONFIRMED", async () => {
    signIn("owner_1");
    seed();
    const res = await patch({ status: "CONFIRMED" });
    expect(res.status).toBe(400);
    expect(fake.state.rentals[0].status).toBe("REQUESTED");
  });

  it("returns 404 for a missing or deleted rental", async () => {
    signIn("owner_1");
    expect((await patch({ status: "DECLINED" }, "missing")).status).toBe(404);
    seed({ deletedAt: new Date() });
    expect((await patch({ status: "DECLINED" })).status).toBe(404);
  });

  it("returns 403 for a stranger", async () => {
    signIn("stranger");
    seed();
    expect((await patch({ status: "WITHDRAWN" })).status).toBe(403);
  });

  it("approves a request: the rental comes back holding its dates", async () => {
    signIn("owner_1");
    seed();
    const res = await patch({ status: "AWAITING_PAYMENT", note: "See you Monday" });
    expect(res.status).toBe(200);
    const { rental } = await res.json();
    expect(rental.status).toBe("AWAITING_PAYMENT");
    expect(rental.holdExpiresAt).toBe("2026-12-18T19:00:00.000Z");
    expect(fake.state.logs[0]).toMatchObject({ note: "See you Monday", actorId: "owner_1" });
  });

  it("returns 409 when the dates are taken by then", async () => {
    signIn("owner_1");
    seed();
    fake.state.rentals.push({ ...fake.state.rentals[0], id: "other", renterId: "x", status: "CONFIRMED" });
    const res = await patch({ status: "AWAITING_PAYMENT" });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Item is already booked for these dates" });
  });

  it("records the return time and keeps the agreed end date", async () => {
    signIn("owner_1");
    seed({ status: "ACTIVE", startDate: new Date("2026-12-10"), endDate: new Date("2026-12-20") });
    const res = await patch({ status: "RETURN_PENDING" });
    expect(res.status).toBe(200);
    const row = fake.state.rentals[0];
    expect(row.returnedAt).toEqual(NOW);
    expect(row.endDate).toEqual(new Date("2026-12-20"));
  });

  it("keeps a removed listing removed when its rental comes back", async () => {
    signIn("owner_1");
    fake.state.items[0].listingStatus = "REMOVED";
    const before = { ...fake.state.items[0] };
    seed({ status: "ACTIVE", startDate: new Date("2026-12-10") });
    expect((await patch({ status: "RETURN_PENDING" })).status).toBe(200);
    expect(fake.state.items[0]).toEqual(before);
  });

  it("returns 409 when another request moved the rental first", async () => {
    signIn("owner_1");
    seed();
    // The renter withdrew after our read: we still see REQUESTED.
    const findUnique = fake.db.rental.findUnique;
    fake.db.rental.findUnique = async (args: any) => ({
      ...(await findUnique(args)),
      status: "REQUESTED",
    });
    fake.state.rentals[0].status = "WITHDRAWN";
    try {
      const res = await patch({ status: "DECLINED" });
      expect(res.status).toBe(409);
      expect(fake.state.rentals[0].status).toBe("WITHDRAWN");
      expect(fake.state.logs).toHaveLength(0);
    } finally {
      fake.db.rental.findUnique = findUnique;
    }
  });

  it("returns 500 on unexpected database errors", async () => {
    signIn("owner_1");
    const findUnique = fake.db.rental.findUnique;
    fake.db.rental.findUnique = async () => {
      throw new Error("DB down");
    };
    try {
      expect((await patch({ status: "DECLINED" })).status).toBe(500);
    } finally {
      fake.db.rental.findUnique = findUnique;
    }
  });
});
