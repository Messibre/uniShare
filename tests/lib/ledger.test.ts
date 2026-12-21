import { describe, it, expect, beforeEach } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createFakeRentalDb } from "@/tests/helpers/fake-rental-db";
import {
  balancesOf,
  ledgerKey,
  recordEntries,
  recordEntry,
  rentalBalances,
  type LedgerEntryInput,
} from "@/lib/ledger";

const fake = createFakeRentalDb();
const db = fake.db as any;

const borrower = { role: "BORROWER", userId: "renter_1" } as const;
const lender = { role: "LENDER", userId: "owner_1" } as const;

const rent = (over: Partial<LedgerEntryInput> = {}): LedgerEntryInput => ({
  rentalId: "rental_1",
  paymentId: "pay_1",
  type: "RENT_RECEIVED",
  amount: 200,
  party: borrower,
  idempotencyKey: ledgerKey("pay_1", "RENT_RECEIVED"),
  ...over,
});

beforeEach(() => fake.reset());

describe("recordEntry()", () => {
  it("writes an entry with its party, amount and key", async () => {
    expect(await recordEntry(db, rent())).toBe(true);

    expect(fake.state.ledger).toEqual([
      expect.objectContaining({
        rentalId: "rental_1",
        paymentId: "pay_1",
        type: "RENT_RECEIVED",
        amount: 200,
        party: "BORROWER",
        partyUserId: "renter_1",
        idempotencyKey: "RENT_RECEIVED:pay_1",
        createdBy: null,
      }),
    ]);
  });

  it("writes nothing the second time a key is used, so a replay cannot double-count", async () => {
    await recordEntry(db, rent());
    expect(await recordEntry(db, rent({ amount: 999 }))).toBe(false);

    expect(fake.state.ledger).toHaveLength(1);
    expect(fake.state.ledger[0].amount).toBe(200);
  });

  it("stores no user for the platform", async () => {
    await recordEntry(
      db,
      rent({ type: "PROCESSOR_FEE", amount: 10.5, party: { role: "PLATFORM" }, idempotencyKey: "fee" }),
    );
    expect(fake.state.ledger[0]).toMatchObject({ party: "PLATFORM", partyUserId: null, amount: 10.5 });
  });

  it("refuses an amount of zero or one that is not whole santim", async () => {
    await expect(recordEntry(db, rent({ amount: 0 }))).rejects.toThrow(RangeError);
    await expect(recordEntry(db, rent({ amount: 0.001 }))).rejects.toThrow(RangeError);
    expect(fake.state.ledger).toHaveLength(0);
  });
});

describe("recordEntries()", () => {
  it("counts only the entries it wrote", async () => {
    await recordEntry(db, rent());
    const written = await recordEntries(db, [
      rent(),
      rent({ type: "DEPOSIT_RECEIVED", amount: 100, idempotencyKey: ledgerKey("pay_1", "DEPOSIT_RECEIVED") }),
    ]);
    expect(written).toBe(1);
    expect(fake.state.ledger.map((e) => e.type)).toEqual(["RENT_RECEIVED", "DEPOSIT_RECEIVED"]);
  });
});

describe("balances", () => {
  it("adds each entry type into the balances it moves", () => {
    const b = balancesOf([
      { type: "RENT_RECEIVED", amount: 200 },
      { type: "DEPOSIT_RECEIVED", amount: 100 },
      { type: "PROCESSOR_FEE", amount: 10.5 },
      { type: "COMMISSION", amount: 20 },
      { type: "LENDER_EARNING", amount: 180 },
      { type: "DEPOSIT_RELEASED", amount: 60 },
      { type: "DEPOSIT_TO_LENDER", amount: 40 },
      { type: "REFUND_SENT", amount: 60 },
      { type: "PAYOUT_SENT", amount: 100 },
    ]);
    expect(b).toEqual({
      rentHeld: 0,
      depositHeld: 0,
      owedToBorrower: 0,
      owedToLender: 120,
      platformCost: 10.5,
      platformRevenue: 20,
    });
  });

  it("counts a platform item's rent and kept deposit as platform revenue (F3)", () => {
    const b = balancesOf([
      { type: "RENT_RECEIVED", amount: 200 },
      { type: "DEPOSIT_RECEIVED", amount: 100 },
      { type: "PLATFORM_RENT", amount: 200 },
      { type: "PLATFORM_DEPOSIT", amount: 100 },
    ]);
    expect(b).toMatchObject({ rentHeld: 0, depositHeld: 0, owedToLender: 0, platformRevenue: 300 });
  });

  it("lets a negative entry correct an earlier one", () => {
    const b = balancesOf([
      { type: "REFUND_OWED", amount: 300 },
      { type: "REFUND_OWED", amount: -50 },
    ]);
    expect(b.owedToBorrower).toBe(250);
  });

  it("reads a rental's balances from its entries alone", async () => {
    await recordEntries(db, [
      rent(),
      rent({ type: "DEPOSIT_RECEIVED", amount: 100, idempotencyKey: "d1" }),
      rent({ rentalId: "rental_2", type: "REFUND_OWED", amount: 300, idempotencyKey: "r2" }),
      rent({ type: "DEPOSIT_TO_LENDER", amount: 100, party: lender, idempotencyKey: "dl1" }),
    ]);

    expect(await rentalBalances(db, "rental_1")).toMatchObject({
      rentHeld: 200,
      depositHeld: 0,
      owedToLender: 100,
      owedToBorrower: 0,
    });
  });
});

// F9: entries are only ever added. Nothing outside the generated client may
// update, upsert or delete one.
describe("append-only", () => {
  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (name === "generated" || name === "node_modules") return [];
      if (statSync(path).isDirectory()) return sources(path);
      return /\.(ts|tsx)$/.test(name) ? [path] : [];
    });
  }

  it("has no code that changes or removes a ledger entry", () => {
    const offenders = ["app", "lib", "prisma"]
      .flatMap(sources)
      .filter((file) =>
        /ledgerEntry\s*\.\s*(update|updateMany|upsert|delete|deleteMany)\b/.test(
          readFileSync(file, "utf8"),
        ),
      );
    expect(offenders).toEqual([]);
  });
});
