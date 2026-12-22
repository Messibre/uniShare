import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAuth: vi.fn(),
}));

import { requireAuth } from "@/lib/auth-guard";
import { GET } from "@/app/api/v1/payouts/route";
import { makeRequest } from "@/tests/test/helpers";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue({ id: "owner_1", role: "STUDENT" } as never);
  prismaMock.ledgerEntry.findMany.mockResolvedValue([]);
  prismaMock.payoutAccount.findUnique.mockResolvedValue(null);
});

describe("GET /payouts", () => {
  it("lists only the signed-in owner's latest payouts, without internal fields", async () => {
    const payout = { id: "po1", amount: 360, status: "SENT", reference: "CBE-1", sentAt: "2026-12-18T09:00:00.000Z" };
    prismaMock.payout.findMany.mockResolvedValue([payout]);
    const res = await GET(makeRequest("/api/v1/payouts"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ hasAccount: false, payouts: [payout] });
    const query = prismaMock.payout.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ lenderId: "owner_1" });
    expect(Object.keys(query.select).sort()).toEqual(["amount", "id", "reference", "sentAt", "status"]);
  });
});
