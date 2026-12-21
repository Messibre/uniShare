import prisma from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma";
import {
  verifyChapaPayment,
  isPaymentValid,
  processorFee,
  type VerifyPaymentResponse,
} from "@/lib/chapa";
import { sendPaymentConfirmationEmail, sendPaymentRefundOwedEmail } from "@/lib/email";
import { ledgerKey, recordEntries, type LedgerEntryInput } from "@/lib/ledger";
import { logger } from "@/lib/logger";
import { parseMoney, rentAndDeposit, toMoney } from "@/lib/money";
import { isPastDeadline } from "@/lib/rentals/transitions";
import { transitionRental } from "@/lib/rentals/write";
import { queueRefund } from "@/lib/settlement/settle";

export type FinalizeResult = {
  state: "success" | "failed" | "pending" | "needs_refund" | "not_found";
  rentalId?: string;
};

type Settlement =
  // This call claimed the payment and confirmed the booking.
  | { outcome: "confirmed" }
  // This call claimed the payment, but the booking could not use it.
  | { outcome: "refund_owed" }
  // Another call settled it first; this is its state.
  | { outcome: "already"; state: "success" | "needs_refund" };

type Tx = Prisma.TransactionClient;

/** The rent and deposit inside a payment: stored, or for older payments worked out from the rental. */
function partsOf(payment: {
  rentAmount: Prisma.Decimal | number | null;
  depositAmount: Prisma.Decimal | number | null;
  rental: Parameters<typeof rentAndDeposit>[0];
}) {
  if (payment.rentAmount != null && payment.depositAmount != null) {
    return { rent: toMoney(payment.rentAmount), deposit: toMoney(payment.depositAmount) };
  }
  return rentAndDeposit(payment.rental);
}

/**
 * Settles a payment Chapa has verified as successful, in one transaction:
 * claims it (PENDING or FAILED to SUCCESS, which only one caller can do),
 * confirms the held rental, and writes the ledger entries. A webhook and a
 * browser callback for the same payment converge here; the loser of the
 * claim writes nothing.
 */
async function settle(
  tx: Tx,
  paymentId: string,
  verification: VerifyPaymentResponse,
): Promise<Settlement> {
  const payment = await tx.payment.findUnique({
    where: { id: paymentId },
    include: { rental: { include: { item: true } } },
  });
  if (!payment) throw new Error(`Payment ${paymentId} vanished while settling`);

  const { count } = await tx.payment.updateMany({
    where: { id: payment.id, status: { in: ["PENDING", "FAILED"] } },
    data: {
      status: "SUCCESS",
      metadata: {
        ...((payment.metadata as Record<string, unknown> | null) ?? {}),
        chapa_reference: verification.reference ?? payment.txRef,
        processed_at: new Date().toISOString(),
      },
    },
  });
  if (count === 0) {
    // Read again: the winner may have committed after the read above.
    const current = await tx.payment.findUnique({ where: { id: payment.id } });
    return { outcome: "already", state: current?.status === "NEEDS_REFUND" ? "needs_refund" : "success" };
  }

  const { rental } = payment;
  const borrower = { role: "BORROWER", userId: rental.renterId } as const;
  const entry = (
    type: LedgerEntryInput["type"],
    amount: number,
    party: LedgerEntryInput["party"] = borrower,
  ): LedgerEntryInput => ({
    rentalId: rental.id,
    paymentId: payment.id,
    type,
    amount,
    party,
    idempotencyKey: ledgerKey(payment.id, type),
  });

  // A hold past its end blocks nothing and may already be someone else's
  // dates, even before the expiry job marks it EXPIRED.
  const confirmed =
    rental.status === "AWAITING_PAYMENT" &&
    !isPastDeadline(rental) &&
    (await transitionRental(tx, {
      rental,
      to: "CONFIRMED",
      actor: "SYSTEM",
      note: "Payment successful – rental confirmed",
    }));

  const entries: LedgerEntryInput[] = [];
  const fee = processorFee(verification);
  if (fee !== null) entries.push(entry("PROCESSOR_FEE", fee, { role: "PLATFORM" }));

  if (!confirmed) {
    // The hold ran out, the rental was cancelled, or another payment
    // confirmed it first. No booking; the whole payment goes back (C1).
    await tx.payment.updateMany({
      where: { id: payment.id, status: "SUCCESS" },
      data: { status: "NEEDS_REFUND" },
    });
    entries.push(entry("REFUND_OWED", toMoney(payment.amount)));
    await recordEntries(tx, entries);
    await queueRefund(tx, {
      rentalId: rental.id,
      paymentId: payment.id,
      amount: payment.amount,
      reason: "LATE_PAYMENT",
    });
    logger.error(
      { type: "payment_needs_refund", paymentId: payment.id, rentalId: rental.id },
      "Payment received for a rental that can no longer use it; refund owed",
    );
    return { outcome: "refund_owed" };
  }

  const parts = partsOf(payment);
  if (parts) {
    entries.push(entry("RENT_RECEIVED", parts.rent));
    if (parts.deposit > 0) entries.push(entry("DEPOSIT_RECEIVED", parts.deposit));
  } else {
    // Only a payment started before parts were stored, for an item whose
    // price changed since: an admin records the split by hand.
    logger.error(
      { type: "payment_split_unknown", paymentId: payment.id, rentalId: rental.id },
      "Rental confirmed, but its rent and deposit could not be told apart; no ledger entry written",
    );
  }
  await recordEntries(tx, entries);
  return { outcome: "confirmed" };
}

/**
 * Chapa took money, but not the amount or currency we charged. Never
 * confirm: flag the payment and queue a refund of what Chapa says it took in
 * ETB (else what we charged) for an admin to check. No ledger entry until
 * the admin sends it, since the provider's figure is the thing in doubt.
 */
async function flagMismatch(
  payment: {
    id: string;
    rentalId: string;
    txRef: string;
    amount: Prisma.Decimal;
    metadata: unknown;
  },
  verification: VerifyPaymentResponse,
) {
  const received = verification.currency === "ETB" ? parseMoney(verification.amount) : null;
  const count = await prisma.$transaction(async (tx: Tx) => {
    const flagged = await tx.payment.updateMany({
      where: { id: payment.id, status: { in: ["PENDING", "FAILED"] } },
      data: {
        status: "NEEDS_REFUND",
        metadata: {
          ...((payment.metadata as Record<string, unknown> | null) ?? {}),
          review_reason: "amount_mismatch",
          verified_amount: verification.amount,
          verified_currency: verification.currency,
          flagged_at: new Date().toISOString(),
        },
      },
    });
    if (flagged.count > 0) {
      await queueRefund(tx, {
        rentalId: payment.rentalId,
        paymentId: payment.id,
        amount: received && received > 0 ? received : payment.amount,
        reason: "AMOUNT_MISMATCH",
      });
    }
    return flagged.count;
  });
  if (count > 0) {
    logger.error(
      { type: "payment_amount_mismatch", paymentId: payment.id, txRef: payment.txRef },
      "Chapa verified a different amount or currency; payment flagged for an admin",
    );
  }
}

/**
 * Payment email (N1): a confirmation, or word that a late payment is owed
 * back. Sent once, by the call that settled the payment, after its
 * transaction commits; a failure is logged and changes nothing.
 */
async function emailBorrower(paymentId: string, outcome: "confirmed" | "refund_owed") {
  try {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { rental: { include: { item: true, renter: true } } },
    });
    const rental = payment?.rental;
    if (!payment || !rental?.renter) return;
    const to = { email: rental.renter.email, fullName: rental.renter.fullName };
    if (outcome === "refund_owed") {
      await sendPaymentRefundOwedEmail({
        ...to,
        rentalId: rental.id,
        itemName: rental.item.name,
        amount: payment.amount,
      });
      return;
    }
    const parts = partsOf({ ...payment, rental });
    await sendPaymentConfirmationEmail({
      ...to,
      rentalId: rental.id,
      itemName: rental.item.name,
      startDate: rental.startDate,
      endDate: rental.endDate,
      amount: payment.amount,
      rent: parts?.rent,
      deposit: parts?.deposit,
    });
  } catch (error) {
    logger.error(
      { err: error, paymentId },
      "Payment email failed; the payment itself is recorded",
    );
  }
}

/**
 * Asks Chapa (the source of truth) for the outcome of a transaction and
 * reconciles our records. The webhook, the browser callback and checkout
 * reconciliation all come here, so it is safe to call repeatedly and
 * concurrently.
 */
export async function finalizePayment(txRef: string): Promise<FinalizeResult> {
  const payment = await prisma.payment.findUnique({ where: { txRef } });
  if (!payment) return { state: "not_found" };
  const { rentalId } = payment;

  if (payment.status === "NEEDS_REFUND") return { state: "needs_refund", rentalId };
  if (payment.status === "SUCCESS") return { state: "success", rentalId };

  const verification = await verifyChapaPayment(txRef);
  if (!verification) return { state: "pending", rentalId };

  if (verification.status === "success") {
    if (!isPaymentValid(verification, payment.amount, "ETB")) {
      await flagMismatch(payment, verification);
      return { state: "needs_refund", rentalId };
    }
    const settled = await prisma.$transaction((tx: Tx) =>
      settle(tx, payment.id, verification),
    );
    if (settled.outcome === "already") return { state: settled.state, rentalId };
    await emailBorrower(payment.id, settled.outcome);
    return { state: settled.outcome === "confirmed" ? "success" : "needs_refund", rentalId };
  }

  if (verification.status === "failed" || verification.status === "cancelled") {
    await prisma.payment.updateMany({
      where: { id: payment.id, status: "PENDING" },
      data: {
        status: "FAILED",
        metadata: {
          ...((payment.metadata as Record<string, unknown> | null) ?? {}),
          failure_status: verification.status,
          failed_at: new Date().toISOString(),
        },
      },
    });
    return { state: "failed", rentalId };
  }

  return { state: "pending", rentalId };
}
