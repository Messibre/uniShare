import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("./fake-instance");
  return { default: fake.db };
});

import { fake } from "./fake-instance";
import { resolveDispute } from "@/lib/rentals/disputes";
import { makeRequest } from "@/tests/test/helpers";

// After an admin decides an item was never returned, nobody can hand it over
// again, so the listing stops taking requests (H6).
const NOW = new Date("2026-12-24T09:00:00Z");
const admin = { id: "admin_9", role: "ADMIN" };

function seed(kind: string, listingStatus = "PUBLISHED") {
  fake.state.items.push({ id: "item_1", listingStatus, ownerType: "USER", deposit: 500 });
  fake.state.rentals.push({
    id: "r1",
    itemId: "item_1",
    renterId: "renter_a",
    ownerId: "owner_1",
    status: "DISPUTED",
    startDate: new Date("2026-12-20T00:00:00Z"),
    endDate: new Date("2026-12-22T00:00:00Z"),
    createdAt: new Date("2026-12-18T00:00:00Z"),
    handoverAt: new Date("2026-12-20T09:00:00Z"),
    returnedAt: kind === "MISSING_ITEM" ? null : new Date("2026-12-22T09:00:00Z"),
    deletedAt: null,
    payments: [],
  });
  fake.state.disputes.push({ id: "d1", rentalId: "r1", kind, status: "OPEN", notes: "Never came back" });
}

const resolve = (resolution: string) =>
  resolveDispute({
    disputeId: "d1",
    admin,
    resolution,
    reason: "Renter stopped answering",
    req: makeRequest("/api/v1/admin/disputes/d1", { method: "PATCH" }),
    now: NOW,
  } as any);
const listing = () => fake.state.items[0].listingStatus;

beforeEach(() => fake.reset());

describe("deciding a missing item", () => {
  it.each(["NO_REFUND", "FULL_REFUND"])("withdraws the listing after %s", async (resolution) => {
    seed("MISSING_ITEM");
    expect(await resolve(resolution)).toEqual({ ok: true });
    expect(listing()).toBe("WITHDRAWN");
  });

  it("withdraws a paused listing too, and leaves a removed one removed", async () => {
    seed("MISSING_ITEM", "PAUSED");
    await resolve("NO_REFUND");
    expect(listing()).toBe("WITHDRAWN");

    fake.reset();
    seed("MISSING_ITEM", "REMOVED");
    await resolve("NO_REFUND");
    expect(listing()).toBe("REMOVED");
  });

  it("leaves the listing alone for other disputes", async () => {
    seed("RETURN_CONDITION");
    expect(await resolve("NO_REFUND")).toEqual({ ok: true });
    expect(listing()).toBe("PUBLISHED");
  });
});
