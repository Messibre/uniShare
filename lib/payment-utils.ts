import prisma from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma";
import { verifyChapaPayment, isPaymentValid } from "@/lib/chapa";
import { sendPaymentConfirmationEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { transitionRental } from "@/lib/rentals/write";

export type FinalizeResult = {
  state: "success" | "failed" | "pending" | "needs_refund" | "not_found";
  rentalId?: string;
};

// `confirmed` is true only when this call moved the rental from its hold
// (AWAITING_PAYMENT) to CONFIRMED. Any other state, an expired hold included,
// leaves it as it is, and the caller marks the payment for a refund.
async function confirmRental(tx: Prisma.TransactionClient, rentalId: string) {
  const current = await tx.rental.findUnique({ where: { id: rentalId } });
  if (!current) return { rental: null, confirmed: false };
  if (current.status !== "AWAITING_PAYMENT") return { rental: current, confirmed: false };

  const confirmed = await transitionRental(tx, {
    rental: current,
    to: "CONFIRMED",
    actor: "SYSTEM",
    note: "Payment successful – rental confirmed",
  });
  if (!confirmed) return { rental: current, confirmed: false };
  return { rental: await tx.rental.findUnique({ where: { id: rentalId } }), confirmed: true };
}

export async function confirmRentalAfterPayment(rentalId: string) {
  const { rental } = await prisma.$transaction(
    (tx: Prisma.TransactionClient) => confirmRental(tx, rentalId),
  );
  return rental;
}

/**
 * Marks a payment as paid exactly once. Returns `true` only for the call that
 * actually flipped the payment, so callers can send the confirmation email a
 * single time even when the webhook and the browser callback race.
 */
export async function markPaymentSuccessful(
  txRef: string,
  chapaReference: string,
) {
  const payment = await prisma.payment.findUnique({ where: { txRef } });
  if (!payment) return { payment: null, claimed: false, needsRefund: false };

  // Claim the payment and confirm the rental together, so a crash can never
  // leave a paid payment behind a rental that is still waiting for it.
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // Only PENDING or FAILED payments can be claimed; a retry must not turn
    // a NEEDS_REFUND payment back into SUCCESS.
    const { count } = await tx.payment.updateMany({
      where: { id: payment.id, status: { in: ["PENDING", "FAILED"] } },
      data: {
        status: "SUCCESS",
        metadata: {
          ...((payment.metadata as Record<string, unknown> | null) ?? {}),
          chapa_reference: chapaReference,
          processed_at: new Date().toISOString(),
        },
      },
    });
    if (count === 0) return { payment, claimed: false, needsRefund: false };
    if (!payment.rentalId) return { payment, claimed: true, needsRefund: false };

    const { confirmed } = await confirmRental(tx, payment.rentalId);
    if (confirmed) return { payment, claimed: true, needsRefund: false };

    // The rental was cancelled, or another payment already confirmed it.
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: "NEEDS_REFUND" },
    });
    logger.error(
      { type: "payment_needs_refund", paymentId: payment.id, rentalId: payment.rentalId },
      "Payment received for a rental that can no longer use it; refund needed",
    );
    return { payment, claimed: true, needsRefund: true };
  });
}

export async function handleSuccessfulPayment(
  txRef: string,
  chapaReference: string,
) {
  const { payment } = await markPaymentSuccessful(txRef, chapaReference);
  if (!payment) return null;
  return prisma.payment.findUnique({ where: { txRef } });
}

async function sendConfirmationFor(txRef: string) {
  const payment = await prisma.payment.findUnique({
    where: { txRef },
    include: { rental: { include: { item: true, renter: true } } },
  });
  if (!payment?.rental?.renter) return;

  try {
    await sendPaymentConfirmationEmail({
      email: payment.rental.renter.email,
      fullName: payment.rental.renter.fullName,
      rentalId: payment.rental.id,
      itemName: payment.rental.item.name,
      startDate: payment.rental.startDate,
      endDate: payment.rental.endDate,
      amount: payment.amount,
    });
  } catch (error) {
    logger.error(
      { err: error, txRef },
      "Payment confirmation email failed; payment itself is confirmed",
    );
  }
}

/**
 * Asks Chapa (the source of truth) for the outcome of a transaction and
 * reconciles our records: confirms the rental and emails the renter on
 * success, or marks the payment failed. Safe to call repeatedly.
 */
export async function finalizePayment(txRef: string): Promise<FinalizeResult> {
  const payment = await prisma.payment.findUnique({ where: { txRef } });
  if (!payment) return { state: "not_found" };

  if (payment.status === "NEEDS_REFUND") {
    return { state: "needs_refund", rentalId: payment.rentalId };
  }

  if (payment.status === "SUCCESS") {
    // Repairs a hold left unconfirmed by the older, non-atomic confirmation
    // path. A no-op once the rental has left AWAITING_PAYMENT.
    await confirmRentalAfterPayment(payment.rentalId);
    return { state: "success", rentalId: payment.rentalId };
  }

  const verification = await verifyChapaPayment(txRef);
  if (!verification) {
    return { state: "pending", rentalId: payment.rentalId };
  }

  if (verification.status === "success") {
    if (!isPaymentValid(verification, payment.amount, "ETB")) {
      logger.error({ txRef }, "Chapa verification amount/currency mismatch");
      return { state: "failed", rentalId: payment.rentalId };
    }
    const { claimed, needsRefund } = await markPaymentSuccessful(txRef, txRef);
    if (needsRefund) return { state: "needs_refund", rentalId: payment.rentalId };
    if (claimed) await sendConfirmationFor(txRef);
    return { state: "success", rentalId: payment.rentalId };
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
    return { state: "failed", rentalId: payment.rentalId };
  }

  return { state: "pending", rentalId: payment.rentalId };
}
