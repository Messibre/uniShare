import { describe, it, expect, beforeEach } from "vitest";
import { createFakeRentalDb } from "@/tests/helpers/fake-rental-db";
import { balancesOf, ledgerKey } from "@/lib/ledger";
import { settleCompletion } from "@/lib/settlement/settle";

const fake = createFakeRentalDb();
const db = fake.db as any;
const settle = (id = "r1") => db.$transaction((tx: any) => settleCompletion(tx, id));

function seed({
  rent = 1234.55,
  deposit = 500,
  depositOutcome = "PARTIAL_REFUND" as string | null,
  depositToLender = 150.5 as number | null,
  ownerType = "USER",
} = {}) {
  fake.state.items.push({ id: "item_1", status: "AVAILABLE", ownerType });
  fake.state.rentals.push({
    id: "r1",
    itemId: "item_1",
    renterId: "renter_a",
    ownerId: "owner_1",
    status: "RETURN_PENDING",
    returnedAt: new Date("2026-12-22T09:00:00Z"),
    depositOutcome,
    depositToLender,
    deletedAt: null,
  });
  const received = (type: "RENT_RECEIVED" | "DEPOSIT_RECEIVED", amount: number) => ({
    rentalId: "r1",
    paymentId: "pay_1",
    type,
    amount,
    party: "BORROWER",
    partyUserId: "renter_a",
    idempotencyKey: ledgerKey("pay_1", type),
  });
  fake.state.ledger.push(received("RENT_RECEIVED", rent));
  if (deposit > 0) fake.state.ledger.push(received("DEPOSIT_RECEIVED", deposit));
}

const written = () => fake.state.ledger.filter((e) => !e.type.endsWith("_RECEIVED"));
const balances = () => balancesOf(fake.state.ledger as any);

beforeEach(() => fake.reset());

describe("settling a completed rental", () => {
  it("takes 10% of the rent once, half up, and owes the lender the rest plus their deposit share", async () => {
    seed();
    expect(await settle()).toBe(true);

    expect(fake.state.rentals[0].status).toBe("COMPLETED");
    expect(fake.state.logs.at(-1)).toMatchObject({ oldStatus: "RETURN_PENDING", newStatus: "COMPLETED", actorId: null });
    // 10% of 1,234.55 is 123.455, rounded half up to 123.46.
    expect(written()).toEqual([
      expect.objectContaining({ type: "COMMISSION", amount: 123.46, party: "PLATFORM", partyUserId: null, idempotencyKey: "COMMISSION:r1" }),
      expect.objectContaining({ type: "LENDER_EARNING", amount: 1111.09, party: "LENDER", partyUserId: "owner_1", idempotencyKey: "LENDER_EARNING:r1" }),
      expect.objectContaining({ type: "DEPOSIT_TO_LENDER", amount: 150.5, party: "LENDER", partyUserId: "owner_1" }),
      expect.objectContaining({ type: "DEPOSIT_RELEASED", amount: 349.5, party: "BORROWER", partyUserId: "renter_a", paymentId: "pay_1" }),
    ]);
    expect(balances()).toEqual({
      rentHeld: 0,
      depositHeld: 0,
      owedToBorrower: 349.5,
      owedToLender: 1261.59,
      platformCost: 0,
      platformRevenue: 123.46,
    });
  });

  it("queues the borrower's deposit refund for an admin to send", async () => {
    seed();
    await settle();
    expect(fake.state.refunds).toEqual([
      expect.objectContaining({ rentalId: "r1", paymentId: "pay_1", amount: 349.5, reason: "DEPOSIT", status: "OWED" }),
    ]);
  });

  it("settles once, however often it is called", async () => {
    seed();
    expect(await settle()).toBe(true);
    expect(await settle()).toBe(false);
    expect(written()).toHaveLength(4);
    expect(fake.state.refunds).toHaveLength(1);
  });

  it("settles once when two callers race", async () => {
    seed();
    const results = await Promise.all([settle(), settle()]);
    expect(results.sort()).toEqual([false, true]);
    expect(written()).toHaveLength(4);
    expect(fake.state.refunds).toHaveLength(1);
  });

  it("does nothing until the deposit outcome is decided", async () => {
    seed({ depositOutcome: null, depositToLender: null });
    expect(await settle()).toBe(false);
    expect(fake.state.rentals[0].status).toBe("RETURN_PENDING");
    expect(written()).toEqual([]);
  });

  it("refunds the whole deposit when both sides said OK", async () => {
    seed({ depositOutcome: "FULL_REFUND", depositToLender: 0 });
    await settle();
    expect(written().map((e) => e.type)).toEqual(["COMMISSION", "LENDER_EARNING", "DEPOSIT_RELEASED"]);
    expect(fake.state.refunds[0].amount).toBe(500);
  });

  it("owes no refund when the lender gets the whole deposit", async () => {
    seed({ depositOutcome: "NO_REFUND", depositToLender: 500 });
    await settle();
    expect(written().map((e) => e.type)).toEqual(["COMMISSION", "LENDER_EARNING", "DEPOSIT_TO_LENDER"]);
    expect(fake.state.refunds).toEqual([]);
  });

  it("writes no deposit entries for an item without a deposit", async () => {
    seed({ deposit: 0, depositOutcome: "FULL_REFUND", depositToLender: 0 });
    await settle();
    expect(written().map((e) => e.type)).toEqual(["COMMISSION", "LENDER_EARNING"]);
    expect(fake.state.refunds).toEqual([]);
  });

  it("books a platform item's rent and kept deposit as revenue, with no commission or earning (F3)", async () => {
    seed({ ownerType: "PLATFORM", depositOutcome: "PARTIAL_REFUND", depositToLender: 100 });
    await settle();
    expect(written()).toEqual([
      expect.objectContaining({ type: "PLATFORM_RENT", amount: 1234.55, party: "PLATFORM" }),
      expect.objectContaining({ type: "PLATFORM_DEPOSIT", amount: 100, party: "PLATFORM" }),
      expect.objectContaining({ type: "DEPOSIT_RELEASED", amount: 400 }),
    ]);
    expect(balances()).toMatchObject({ owedToLender: 0, platformRevenue: 1334.55, owedToBorrower: 400 });
  });

  it("never gives the lender more deposit than was held", async () => {
    seed({ deposit: 300, depositOutcome: "NO_REFUND", depositToLender: 500 });
    await settle();
    expect(balances()).toMatchObject({ depositHeld: 0, owedToBorrower: 0 });
    expect(written().find((e) => e.type === "DEPOSIT_TO_LENDER")?.amount).toBe(300);
  });
});
