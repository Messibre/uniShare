import { describe, it, expect, vi, beforeEach } from "vitest";

// The decision rules are covered in tests/lib/rentals/disputes.test.ts; this
// checks the HTTP layer against the in-memory database.
vi.mock("@/lib/prisma", async () => {
  const { fake } = await import("@/tests/lib/rentals/fake-instance");
  return { default: fake.db };
});
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAdmin: vi.fn(),
}));

import { fake } from "@/tests/lib/rentals/fake-instance";
import { requireAdmin } from "@/lib/auth-guard";
import { PATCH } from "@/app/api/v1/admin/disputes/[id]/route";
import { makeRequest, ctx } from "@/tests/test/helpers";

const patch = (body: unknown, id = "d1") =>
  PATCH(makeRequest(`/api/v1/admin/disputes/${id}`, { method: "PATCH", body }), ctx({ id }));

beforeEach(() => {
  fake.reset();
  vi.mocked(requireAdmin).mockResolvedValue({ id: "admin_9", role: "ADMIN" } as any);
  fake.state.items.push({ id: "item_1", status: "RENTED", ownerType: "USER", deposit: 500 });
  fake.state.rentals.push({
    id: "r1",
    itemId: "item_1",
    renterId: "renter_a",
    ownerId: "owner_1",
    status: "DISPUTED",
    startDate: new Date("2026-12-20T00:00:00Z"),
    endDate: new Date("2026-12-22T00:00:00Z"),
    returnedAt: new Date("2026-12-22T09:00:00Z"),
    deletedAt: null,
    payments: [],
  });
  fake.state.disputes.push({ id: "d1", rentalId: "r1", kind: "RETURN_CONDITION", status: "OPEN", notes: "x" });
});

describe("PATCH /api/v1/admin/disputes/[id]", () => {
  it("needs a reason and a known decision", async () => {
    expect((await patch({ resolution: "FULL_REFUND" })).status).toBe(400);
    expect((await patch({ resolution: "KEEP_IT", reason: "x" })).status).toBe(400);
    expect(fake.state.disputes[0].status).toBe("OPEN");
  });

  it("records a partial decision", async () => {
    const res = await patch({ resolution: "PARTIAL_REFUND", depositToLender: "120.50", reason: "Scratched lens" });
    expect(res.status).toBe(200);
    expect(fake.state.rentals[0]).toMatchObject({ depositOutcome: "PARTIAL_REFUND", depositToLender: 120.5 });
  });

  it("refuses a part above the deposit", async () => {
    const res = await patch({ resolution: "PARTIAL_REFUND", depositToLender: 501, reason: "x" });
    expect(res.status).toBe(400);
  });

  it("answers 404 for an unknown dispute and 403 for non-admins", async () => {
    expect((await patch({ resolution: "FULL_REFUND", reason: "x" }, "nope")).status).toBe(404);
    vi.mocked(requireAdmin).mockRejectedValue(new Error("Forbidden – Admin access required"));
    expect((await patch({ resolution: "FULL_REFUND", reason: "x" })).status).toBe(403);
  });
});
