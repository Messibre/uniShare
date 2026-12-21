import { describe, it, expect, vi, beforeEach } from "vitest";
import prismaMock from "@/tests/lib/__mocks__/prisma";

vi.mock("@/lib/prisma", () => ({ default: prismaMock }));
vi.mock("@/lib/auth-guard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth-guard")>()),
  requireAuth: vi.fn(),
}));

import { requireAuth } from "@/lib/auth-guard";
import { GET, PUT } from "@/app/api/v1/payouts/account/route";
import { maskAccountNumber } from "@/lib/settlement/account";
import { makeRequest } from "@/tests/test/helpers";

const lender = { id: "owner_1", role: "STUDENT" };
const put = (body: unknown) => PUT(makeRequest("/api/v1/payouts/account", { method: "PUT", body }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireAuth).mockResolvedValue(lender as any);
  prismaMock.payoutAccount.upsert.mockImplementation(async ({ create }: any) => create);
});

describe("payout account (F7)", () => {
  it("shows the lender their own account", async () => {
    const account = { userId: "owner_1", method: "TELEBIRR", accountName: "Abebe", accountNumber: "+251911234567", bankName: null };
    prismaMock.payoutAccount.findUnique.mockResolvedValue(account);
    const res = await GET(makeRequest("/api/v1/payouts/account"));
    expect(res.status).toBe(200);
    expect((await res.json()).account).toMatchObject({ method: "TELEBIRR", accountNumber: "+251911234567" });
    expect(prismaMock.payoutAccount.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "owner_1" } }),
    );
  });

  it("saves a telebirr number in one form", async () => {
    const res = await put({ method: "TELEBIRR", accountName: "Abebe Kebede", accountNumber: "0911 234 567" });
    expect(res.status).toBe(200);
    expect(prismaMock.payoutAccount.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "owner_1" },
        create: expect.objectContaining({ userId: "owner_1", method: "TELEBIRR", accountNumber: "+251911234567", bankName: null }),
      }),
    );
  });

  it("needs a bank name and a real account number for a bank", async () => {
    expect((await put({ method: "BANK", accountName: "Abebe", accountNumber: "1000123456789" })).status).toBe(400);
    expect((await put({ method: "BANK", accountName: "Abebe", accountNumber: "12ab", bankName: "CBE" })).status).toBe(400);
    expect((await put({ method: "TELEBIRR", accountName: "Abebe", accountNumber: "12345" })).status).toBe(400);
    expect(prismaMock.payoutAccount.upsert).not.toHaveBeenCalled();

    const res = await put({ method: "BANK", accountName: "Abebe", accountNumber: "1000-1234-56789", bankName: "Awash Bank" });
    expect(res.status).toBe(200);
    expect(prismaMock.payoutAccount.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ accountNumber: "1000123456789", bankName: "Awash Bank" }) }),
    );
  });

  it("shows others only the last four digits", () => {
    expect(maskAccountNumber("+251911234567")).toBe("••••4567");
  });
});

describe("GET /api/v1/payouts: a lender's earnings", () => {
  it("totals what is owed and what was paid out", async () => {
    const { GET: earnings } = await import("@/app/api/v1/payouts/route");
    prismaMock.ledgerEntry.findMany.mockResolvedValue([
      { type: "LENDER_EARNING", amount: 180 },
      { type: "DEPOSIT_TO_LENDER", amount: 50 },
      { type: "LENDER_EARNING", amount: 90 },
      { type: "PAYOUT_SENT", amount: 230 },
    ]);
    prismaMock.payoutAccount.findUnique.mockResolvedValue(null);

    const res = await earnings(makeRequest("/api/v1/payouts"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ earnings: { owed: 90, paid: 230 }, hasAccount: false });
    expect(prismaMock.ledgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { party: "LENDER", partyUserId: "owner_1" } }),
    );
  });
});
