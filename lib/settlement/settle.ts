// Settling a rental's money once its outcome is known. The settle functions
// run in the caller's transaction and are safe to repeat: the rental's status
// moves by compare-and-set, ledger keys are unique, and a payment has one
// refund.

import prisma from "@/lib/prisma";
import type { Prisma, RefundReason } from "@/lib/generated/prisma";
import { COMMISSION_BASIS_POINTS } from "@/lib/commission";
import { balancesOf, ledgerKey, recordEntries, type LedgerEntryInput } from "@/lib/ledger";
import { addMoney, percentOf, toMoney, type Money } from "@/lib/money";
import { isReadyForCompletion } from "@/lib/rentals/transitions";
import { transitionRental } from "@/lib/rentals/write";

type Tx = Prisma.TransactionClient;

/** The platform's commission on a lender's rent, in basis points (F2). */
export { COMMISSION_BASIS_POINTS };

/**
 * Puts a refund in the admin "money to send" queue. One per payment: a
 * second call for the same payment adds nothing. The caller writes the
 * ledger entries that make the amount owed.
 */
export async function queueRefund(
  tx: Tx,
  refund: { rentalId: string; paymentId: string; amount: Money; reason: RefundReason },
) {
  const amount = toMoney(refund.amount);
  if (amount <= 0) return false;
  const { count } = await tx.refund.createMany({
    data: [{ ...refund, amount }],
    skipDuplicates: true,
  });
  return count === 1;
}

/** The rental's held balances, and the payment the money came in with. */
async function heldMoney(tx: Tx, rentalId: string) {
  const entries = await tx.ledgerEntry.findMany({
    where: { rentalId },
    select: { type: true, amount: true, paymentId: true },
  });
  const { rentHeld, depositHeld } = balancesOf(entries);
  const paymentId =
    entries.find((e) => e.type === "DEPOSIT_RECEIVED" || e.type === "RENT_RECEIVED")?.paymentId ??
    null;
  return { rentHeld, depositHeld, paymentId };
}

/**
 * Completes a rental whose item is back and whose deposit outcome is
 * decided, and splits its held money (F2, F3, H5, H6):
 *
 * - a lender's item: 10% of the rent is COMMISSION, the rest LENDER_EARNING;
 * - a platform item: all the rent is PLATFORM_RENT, with no commission;
 * - the deposit: depositToLender goes to the lender (PLATFORM_DEPOSIT for a
 *   platform item), the rest is DEPOSIT_RELEASED and queued as a refund.
 *
 * Amounts come from what the ledger holds, so nothing is paid out that was
 * not received. Returns false when the rental is not ready or another call
 * completed it first.
 */
export async function settleCompletion(tx: Tx, rentalId: string): Promise<boolean> {
  const rental = await tx.rental.findUnique({ where: { id: rentalId }, include: { item: true } });
  if (!rental || !isReadyForCompletion(rental)) return false;

  const moved = await transitionRental(tx, {
    rental,
    to: "COMPLETED",
    actor: "SYSTEM",
    note: "Completed: rent and deposit settled",
  });
  if (!moved) return false;

  const { rentHeld, depositHeld, paymentId } = await heldMoney(tx, rental.id);
  const toLender = Math.min(toMoney(rental.depositToLender ?? 0), depositHeld);
  const released = addMoney(depositHeld, -toLender);
  const platformItem = rental.item.ownerType === "PLATFORM";
  const lender = { role: "LENDER", userId: rental.ownerId } as const;
  const platform = { role: "PLATFORM" } as const;
  const commission = platformItem ? 0 : percentOf(rentHeld, COMMISSION_BASIS_POINTS);

  const entry = (
    type: LedgerEntryInput["type"],
    amount: number,
    party: LedgerEntryInput["party"],
    payment: string | null = null,
  ): LedgerEntryInput => ({
    rentalId: rental.id,
    paymentId: payment,
    type,
    amount,
    party,
    idempotencyKey: ledgerKey(rental.id, type),
  });
  const entries = platformItem
    ? [entry("PLATFORM_RENT", rentHeld, platform), entry("PLATFORM_DEPOSIT", toLender, platform)]
    : [
        entry("COMMISSION", commission, platform),
        entry("LENDER_EARNING", addMoney(rentHeld, -commission), lender),
        entry("DEPOSIT_TO_LENDER", toLender, lender),
      ];
  entries.push(
    entry("DEPOSIT_RELEASED", released, { role: "BORROWER", userId: rental.renterId }, paymentId),
  );
  await recordEntries(tx, entries.filter((e) => toMoney(e.amount) !== 0));

  if (released > 0 && paymentId) {
    await queueRefund(tx, { rentalId: rental.id, paymentId, amount: released, reason: "DEPOSIT" });
  }
  return true;
}

/**
 * A paid rental was cancelled before the handover: the renter gets the
 * whole payment back, and nobody earns anything (C1, C6). The held rent is
 * reversed with a negative RENT_RECEIVED and owed back as REFUND_OWED; the
 * held deposit is DEPOSIT_RELEASED. A payment whose parts were never
 * recorded is owed back whole as REFUND_OWED.
 *
 * Call it in the transaction that cancels. Queuing the refund claims the
 * settlement, so a repeat or a race writes nothing more. Returns false when
 * there is nothing to refund or another call settled it.
 */
export async function settleCancellation(tx: Tx, rentalId: string): Promise<boolean> {
  const payment = await tx.payment.findFirst({
    where: { rentalId, status: "SUCCESS" },
    orderBy: { createdAt: "asc" },
  });
  if (!payment) return false;
  const amount = toMoney(payment.amount);
  const claimed = await queueRefund(tx, {
    rentalId,
    paymentId: payment.id,
    amount,
    reason: "CANCELLED",
  });
  if (!claimed) return false;

  const { rentHeld, depositHeld } = await heldMoney(tx, rentalId);
  const party = { role: "BORROWER", userId: payment.EndUserId } as const;
  const entry = (type: LedgerEntryInput["type"], value: number, scope = rentalId): LedgerEntryInput => ({
    rentalId,
    paymentId: payment.id,
    type,
    amount: value,
    party,
    idempotencyKey: ledgerKey(scope, type),
    note: "Cancelled before the handover: full refund (C1)",
  });
  await recordEntries(
    tx,
    [
      entry("RENT_RECEIVED", -rentHeld, `${rentalId}:cancelled`),
      entry("REFUND_OWED", addMoney(amount, -depositHeld)),
      entry("DEPOSIT_RELEASED", depositHeld),
    ].filter((e) => toMoney(e.amount) !== 0),
  );
  return true;
}

const CATCH_UP_BATCH = 200;

/**
 * Completes rentals whose deposit outcome is decided but which are still
 * RETURN_PENDING: a settlement that failed where the outcome was set, or a
 * row from before completion settled. Run by the cron. Returns how many it
 * completed.
 */
export async function settleReadyRentals() {
  const ready = await prisma.rental.findMany({
    where: { status: "RETURN_PENDING", depositOutcome: { not: null }, deletedAt: null },
    select: { id: true },
    orderBy: { updatedAt: "asc" },
    take: CATCH_UP_BATCH,
  });
  let completed = 0;
  for (const { id } of ready) {
    if (await prisma.$transaction((tx) => settleCompletion(tx, id))) completed += 1;
  }
  return completed;
}
