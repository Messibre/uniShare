import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// The lifecycle code runs against the in-memory database. The rules are
// covered in tests/lib/rentals/reports.test.ts; this checks the HTTP layer.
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
import { POST } from "@/app/api/v1/rentals/[id]/reports/route";
import { makeRequest, ctx } from "@/tests/test/helpers";

const NOW = new Date("2026-12-20T12:00:00Z");
const mockedRequireAuth = vi.mocked(requireAuth);

function signIn(id: string, role = "STUDENT") {
  mockedRequireAuth.mockResolvedValue({ id, role } as any);
}

function post(body: unknown, id = "rental_1") {
  return POST(
    makeRequest(`/api/v1/rentals/${id}/reports`, { method: "POST", body }),
    ctx({ id }),
  );
}

function seed(overrides: Record<string, any> = {}) {
  fake.state.rentals.push({
    id: "rental_1",
    itemId: "item_1",
    renterId: "renter_1",
    ownerId: "owner_1",
    status: "ACTIVE",
    startDate: new Date("2026-12-20T00:00:00Z"),
    endDate: new Date("2026-12-22T00:00:00Z"),
    createdAt: new Date("2026-12-18T00:00:00Z"),
    handoverAt: new Date("2026-12-20T09:00:00Z"),
    holdExpiresAt: null,
    returnedAt: null,
    deletedAt: null,
    ...overrides,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  fake.reset();
  fake.state.items.push({ id: "item_1", status: "RENTED", listingStatus: "PUBLISHED", ownerType: "USER" });
});
afterEach(() => vi.useRealTimers());

describe("POST /api/v1/rentals/[id]/reports", () => {
  it("returns 401 when unauthenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new Error("Unauthorized"));
    expect((await post({ type: "HANDOVER_OBJECTION", note: "x" })).status).toBe(401);
  });

  it("returns 400 for an unknown report or a missing note", async () => {
    signIn("renter_1");
    seed();
    expect((await post({ type: "SOMETHING" })).status).toBe(400);
    expect((await post({ type: "HANDOVER_OBJECTION", note: " " })).status).toBe(400);
  });

  it("returns 404 for a missing rental and 403 for a stranger", async () => {
    signIn("stranger");
    expect((await post({ type: "HANDOVER_OBJECTION", note: "x" }, "missing")).status).toBe(404);
    seed();
    expect((await post({ type: "HANDOVER_OBJECTION", note: "x" })).status).toBe(403);
  });

  it("files the renter's objection and returns the disputed rental", async () => {
    signIn("renter_1");
    seed();
    const res = await post({ type: "HANDOVER_OBJECTION", note: "Not the item in the photos" });
    expect(res.status).toBe(200);
    expect((await res.json()).rental.status).toBe("DISPUTED");
    expect(fake.state.disputes[0]).toMatchObject({ kind: "HANDOVER", notes: "Not the item in the photos" });
  });

  it("reschedules after a first no-show", async () => {
    signIn("owner_1");
    seed({ status: "CONFIRMED", handoverAt: null });
    const res = await post({ type: "NO_SHOW", newStartDate: "2026-12-26T00:00:00.000Z" });
    expect(res.status).toBe(200);
    expect((await res.json()).rental.startDate).toBe("2026-12-26T00:00:00.000Z");
    expect((await post({ type: "NO_SHOW", newStartDate: "tomorrow" })).status).toBe(400);
  });

  it("takes a condition verdict with an uploaded photo, and needs a note for a problem", async () => {
    signIn("renter_1");
    seed({ status: "RETURN_PENDING", returnedAt: new Date("2026-12-20T10:00:00Z") });
    expect((await post({ type: "CONDITION", verdict: "PROBLEM" })).status).toBe(400);
    expect(
      (await post({ type: "CONDITION", verdict: "OK", photoUrl: "https://evil.example/x.jpg" })).status,
    ).toBe(400);
    const photoUrl = "https://res.cloudinary.com/demo/image/upload/v1/back.jpg";
    const res = await post({ type: "CONDITION", verdict: "OK", photoUrl });
    expect(res.status).toBe(200);
    expect(fake.state.rentals[0]).toMatchObject({ renterCondition: "OK", renterConditionPhotoUrl: photoUrl });
  });

  it("lets the owner report an overdue item as not returned", async () => {
    signIn("owner_1");
    seed({ status: "OVERDUE" });
    const res = await post({ type: "MISSING_ITEM", note: "No answer since Monday" });
    expect(res.status).toBe(200);
    expect(fake.state.disputes[0]).toMatchObject({ kind: "MISSING_ITEM" });
  });
});
