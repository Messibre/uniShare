import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));
vi.mock("@/lib/auth", () => ({ verifyAccessToken: vi.fn() }));

import { verifyAccessToken } from "@/lib/auth";
import { GET } from "@/app/api/v1/admin/money/route";
import { makeRequest } from "@/tests/test/helpers";

const admin = { id: "admin_9", fullName: "Admin", email: "a@x.et", role: "ADMIN", isDemoAdmin: false, deletedAt: null };
const lender = { id: "owner_1", fullName: "Sara Lender", email: "sara@x.et", phone: "+251911000000" };

function signInAs(user: typeof admin) {
  vi.mocked(verifyAccessToken).mockReturnValue({ userId: user.id, role: user.role } as any);
  prismaMock.endUser.findUnique.mockResolvedValue(user);
}

async function load() {
  const res = await GET(makeRequest("/api/v1/admin/money", { cookies: { accessToken: "t" } }));
  expect(res.status).toBe(200);
  return res.json();
}

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.refund.findMany.mockResolvedValue([
    {
      id: "rf1",
      amount: 700,
      reason: "CANCELLED",
      status: "OWED",
      createdAt: new Date("2026-12-20T00:00:00Z"),
      rental: { id: "r1", ownerId: "owner_1", item: { name: "Camera" }, renter: { id: "renter_a", fullName: "Abebe", email: "ab@x.et", phone: null } },
      payment: { txRef: "ush_1", metadata: null },
    },
  ]);
  prismaMock.payout.findMany.mockResolvedValue([
    {
      id: "po1",
      lenderId: "owner_1",
      amount: 320,
      status: "OWED",
      periodStart: new Date("2026-12-21T00:00:00Z"),
      lender: {
        ...lender,
        payoutAccount: { method: "TELEBIRR", accountName: "Sara", accountNumber: "+251911234567", bankName: null },
      },
      _count: { lines: 2 },
    },
  ]);
  prismaMock.ledgerEntry.findMany.mockResolvedValue([
    { rentalId: "r7", partyUserId: "owner_2", amount: 45 },
  ]);
  prismaMock.payoutAccount.findMany.mockResolvedValue([]);
  prismaMock.endUser.findMany.mockResolvedValue([{ id: "owner_2", fullName: "No Account", email: "na@x.et", phone: null }]);
  prismaMock.rentalStatusLog.findMany.mockResolvedValue([
    { actorId: "owner_1", rental: { ownerId: "owner_1" } },
    { actorId: "owner_1", rental: { ownerId: "owner_1" } },
  ]);
});

describe("GET /api/v1/admin/money", () => {
  it("lists refunds, payouts with the full account, and blocked lenders", async () => {
    signInAs(admin);
    const body = await load();
    expect(body.refunds).toEqual([
      expect.objectContaining({ id: "rf1", amount: 700, reason: "CANCELLED", borrower: expect.objectContaining({ fullName: "Abebe" }), lenderCancellations: 2 }),
    ]);
    expect(body.payouts).toEqual([
      expect.objectContaining({
        id: "po1",
        amount: 320,
        rentals: 2,
        lender: expect.objectContaining({ fullName: "Sara Lender", cancellations: 2 }),
        account: expect.objectContaining({ accountNumber: "+251911234567" }),
      }),
    ]);
    expect(body.unbatched).toEqual([
      expect.objectContaining({ lenderId: "owner_2", fullName: "No Account", amount: 45, hasAccount: false, cancellations: 0 }),
    ]);
  });

  it("says who sent the money, for the admins who share the queue", async () => {
    signInAs(admin);
    prismaMock.refund.findMany.mockResolvedValue([
      {
        id: "rf2",
        amount: 700,
        reason: "DEPOSIT",
        status: "SENT",
        sentById: "admin_2",
        rental: { id: "r1", ownerId: "owner_1", item: { name: "Camera" }, renter: lender },
        payment: { txRef: "ush_1", metadata: null },
      },
    ]);
    prismaMock.endUser.findMany.mockResolvedValue([{ id: "admin_2", fullName: "Hanna" }]);
    const body = await load();
    expect(body.refunds[0].sentBy).toBe("Hanna");
    expect(new Date(body.batchWeek).getUTCDay()).toBe(1);
  });

  it("never shows the demo login a full account number", async () => {
    signInAs({ ...admin, isDemoAdmin: true });
    const body = await load();
    expect(body.payouts[0].account.accountNumber).toBe("••••4567");
  });
});
