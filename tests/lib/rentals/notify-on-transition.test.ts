import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Every status change goes through transitionRental or POST /rentals, so these
// check that both tell the right people, once.
vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("./fake-instance");
  return { default: fake.db };
});

vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAuth: vi.fn(),
}));

import { fake } from "./fake-instance";
import { requireAuth } from "@/lib/auth-guard";
import { changeRentalStatus } from "@/lib/rentals/actions";
import { transitionRental } from "@/lib/rentals/write";
import { POST } from "@/app/api/v1/rentals/route";
import { makeRequest } from "@/tests/test/helpers";

const NOW = new Date("2026-12-18T09:00:00Z");
const owner = { id: "owner_1", role: "STUDENT" };
const renter = { id: "renter_1", role: "STUDENT", isIdVerified: true };

const received = () => fake.state.notifications.map((n) => `${n.userId}:${n.type}`).sort();

function requested(overrides: Record<string, any> = {}) {
  fake.state.rentals.push({
    id: "r1",
    itemId: "item_1",
    renterId: renter.id,
    ownerId: owner.id,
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
  fake.state.users.push({ id: owner.id }, { id: renter.id });
  fake.state.items.push({
    id: "item_1",
    ownerId: owner.id,
    ownerType: "USER",
    status: "AVAILABLE",
    listingStatus: "PUBLISHED",
    pricePerDay: 50,
    deposit: 20,
  });
});
afterEach(() => vi.useRealTimers());

describe("rental notifications", () => {
  it("tells the owner about a new request, and not the renter who sent it", async () => {
    vi.mocked(requireAuth).mockResolvedValue(renter as any);
    const res = await POST(
      makeRequest("/api/v1/rentals", {
        method: "POST",
        body: {
          itemId: "item_1",
          startDate: "2026-12-20T00:00:00.000Z",
          endDate: "2026-12-22T00:00:00.000Z",
        },
      }),
    );
    expect(res.status).toBe(201);
    expect(received()).toEqual(["owner_1:REQUEST_RECEIVED"]);
  });

  it("tells the renter their request was approved, and not the owner who approved it", async () => {
    requested();
    const result = await changeRentalStatus({ rentalId: "r1", user: owner, to: "AWAITING_PAYMENT", now: NOW });
    expect(result.ok).toBe(true);
    expect(received()).toEqual(["renter_1:REQUEST_APPROVED"]);
  });

  it("a retried transition notifies nobody a second time", async () => {
    requested();
    const stale = { id: "r1", status: "REQUESTED" as const, itemId: "item_1" };
    const move = () =>
      fake.db.$transaction((tx) =>
        transitionRental(tx as any, { rental: stale, to: "DECLINED", actor: "OWNER", actorId: owner.id }),
      );
    expect(await move()).toBe(true);
    expect(await move()).toBe(false);
    expect(received()).toEqual(["renter_1:REQUEST_DECLINED"]);
  });

  it("two approvals of one request at once notify the renter once", async () => {
    requested();
    const approve = () => changeRentalStatus({ rentalId: "r1", user: owner, to: "AWAITING_PAYMENT", now: NOW });
    const results = await Promise.all([approve(), approve()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(received()).toEqual(["renter_1:REQUEST_APPROVED"]);
  });
});
