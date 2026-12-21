// The money ledger (F9). Every money movement on a rental is one entry, and
// entries are only ever added: this module has no way to change or remove
// one, the database refuses UPDATE and DELETE, and a mistake is corrected by
// a new entry with a negative amount.

import type { LedgerEntryType, Prisma } from "@/lib/generated/prisma";
// Relative, with its extension: prisma/seed-demo.ts runs this file under
// plain Node, which does not resolve the "@/" alias.
import { addMoney, toMoney, type Money } from "./money.ts";

/** Whose money an entry concerns. The platform has no user id. */
export type LedgerParty =
  | { role: "PLATFORM" }
  | { role: "BORROWER" | "LENDER"; userId: string };

export type LedgerEntryInput = {
  rentalId: string;
  paymentId?: string | null;
  type: LedgerEntryType;
  /** Positive moves money the way the type says; negative corrects. */
  amount: Money;
  party: LedgerParty;
  /** Unique per movement; see ledgerKey. */
  idempotencyKey: string;
  /** The user recording it; omit for the system. */
  createdBy?: string | null;
  note?: string;
};

type LedgerDb = Pick<Prisma.TransactionClient, "ledgerEntry">;

/**
 * The idempotency key for one movement: its type and the thing it belongs
 * to, such as a payment id for money received or a rental id for its
 * commission. The same movement always gets the same key.
 */
export function ledgerKey(scope: string, type: LedgerEntryType) {
  return `${type}:${scope}`;
}

function row(entry: LedgerEntryInput) {
  const amount = toMoney(entry.amount);
  if (amount === 0) throw new RangeError("A ledger entry cannot be zero");
  return {
    rentalId: entry.rentalId,
    paymentId: entry.paymentId ?? null,
    type: entry.type,
    amount,
    party: entry.party.role,
    partyUserId: entry.party.role === "PLATFORM" ? null : entry.party.userId,
    idempotencyKey: entry.idempotencyKey,
    createdBy: entry.createdBy ?? null,
    note: entry.note ?? null,
  };
}

/**
 * Appends entries, skipping any whose key is already used (ON CONFLICT DO
 * NOTHING, which leaves a surrounding transaction usable). Returns how many
 * were new.
 */
export async function recordEntries(db: LedgerDb, entries: LedgerEntryInput[]) {
  if (entries.length === 0) return 0;
  const { count } = await db.ledgerEntry.createMany({
    data: entries.map(row),
    skipDuplicates: true,
  });
  return count;
}

/** Appends one entry. False when its key was already used. */
export async function recordEntry(db: LedgerDb, entry: LedgerEntryInput) {
  return (await recordEntries(db, [entry])) === 1;
}

const BALANCES = [
  "rentHeld", // rental fees received and not yet split at completion
  "depositHeld", // deposits received and not yet released or paid out
  "owedToBorrower", // refunds owed and not yet sent
  "owedToLender", // lender money owed and not yet paid out
  "platformCost", // processor fees the platform paid (F4)
  "platformRevenue", // commission earned (F2), and platform items' rent (F3)
] as const;

export type Balances = Record<(typeof BALANCES)[number], number>;
type Balance = keyof Balances;

/**
 * What each entry type does to the balances: +1 adds its amount, -1
 * subtracts it. The one place that gives entry types their meaning.
 */
const EFFECTS: Record<LedgerEntryType, Partial<Record<Balance, 1 | -1>>> = {
  RENT_RECEIVED: { rentHeld: 1 },
  DEPOSIT_RECEIVED: { depositHeld: 1 },
  PROCESSOR_FEE: { platformCost: 1 },
  // Money owed back that was never held, such as a payment after its hold
  // ended. A refund of held money pairs this with a correcting entry.
  REFUND_OWED: { owedToBorrower: 1 },
  REFUND_SENT: { owedToBorrower: -1 },
  DEPOSIT_RELEASED: { depositHeld: -1, owedToBorrower: 1 },
  DEPOSIT_TO_LENDER: { depositHeld: -1, owedToLender: 1 },
  COMMISSION: { rentHeld: -1, platformRevenue: 1 },
  LENDER_EARNING: { rentHeld: -1, owedToLender: 1 },
  PAYOUT_SENT: { owedToLender: -1 },
  // A platform item has no lender to pay: its rent and any deposit it keeps
  // are revenue, with no commission entry (F3).
  PLATFORM_RENT: { rentHeld: -1, platformRevenue: 1 },
  PLATFORM_DEPOSIT: { depositHeld: -1, platformRevenue: 1 },
};

/** Sums entries into balances, exactly, in ETB. */
export function balancesOf(entries: { type: LedgerEntryType; amount: Money }[]): Balances {
  const terms = Object.fromEntries(BALANCES.map((b) => [b, [] as number[]])) as Record<
    Balance,
    number[]
  >;
  for (const { type, amount } of entries) {
    for (const [balance, sign] of Object.entries(EFFECTS[type]) as [Balance, 1 | -1][]) {
      const value = toMoney(amount);
      terms[balance].push(sign === 1 ? value : -value);
    }
  }
  return Object.fromEntries(BALANCES.map((b) => [b, addMoney(...terms[b])])) as Balances;
}

/** A rental's balances, from its ledger entries. */
export async function rentalBalances(db: LedgerDb, rentalId: string) {
  const entries = await db.ledgerEntry.findMany({
    where: { rentalId },
    select: { type: true, amount: true },
  });
  return balancesOf(entries);
}
