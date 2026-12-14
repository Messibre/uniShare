import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
  verifyChapaPayment,
  isPaymentValid,
  verifyWebhookSignature,
} from "@/lib/chapa";
import { markPaymentSuccessful } from "@/lib/payment-utils";
import {
  sendPaymentConfirmationEmail,
  sendPaymentFailedEmail,
} from "@/lib/email";
import { logger } from "@/lib/logger";
import { env } from "@/lib/env";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature =
      req.headers.get("chapa-signature") ||
      req.headers.get("x-chapa-signature");

    if (!env.CHAPA_WEBHOOK_SECRET) {
      logger.warn(
        { type: "webhook_secret_missing" },
        "CHAPA_WEBHOOK_SECRET is not set; every Chapa webhook is rejected.",
      );
    }

    if (!verifyWebhookSignature(rawBody, signature)) {
      logger.warn(
        { type: "webhook_signature_invalid" },
        "Rejected Chapa webhook with invalid signature",
      );
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    let body;
    try {
      body = JSON.parse(rawBody);
    } catch {
      // A malformed body stays malformed, so a retry cannot help.
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const { event, status, tx_ref, reference } = body;
    logger.info(
      { type: "webhook_received", event, status, tx_ref },
      "Chapa webhook received",
    );

    const payment = await prisma.payment.findUnique({
      where: { txRef: tx_ref },
      include: {
        rental: {
          include: {
            item: true,
            renter: true,
          },
        },
      },
    });

    if (!payment) {
      logger.error({ type: "webhook_payment_not_found", tx_ref }, "Payment not found");
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }

    if (event === "charge.success" && status === "success") {
      if (payment.status === "SUCCESS" || payment.status === "NEEDS_REFUND") {
        return NextResponse.json(
          { message: "Already processed" },
          { status: 200 },
        );
      }

      // Verify with Chapa (source of truth)
      const verification = await verifyChapaPayment(tx_ref);
      if (!verification) {
        // Chapa could not confirm the payment right now. 503 makes it retry.
        logger.error({ type: "webhook_verification_failed", tx_ref }, "Chapa verification failed");
        return NextResponse.json(
          { error: "Verification unavailable" },
          { status: 503 },
        );
      }

      const isValid = isPaymentValid(verification, payment.amount, "ETB");
      if (!isValid) {
        logger.error({ type: "webhook_verification_mismatch", tx_ref }, "Chapa verification mismatch");
        return NextResponse.json(
          { error: "Verification mismatch" },
          { status: 400 },
        );
      }

      // The browser callback may already have confirmed this payment; only the
      // call that flips PENDING -> SUCCESS should send the confirmation email.
      const { claimed, needsRefund } = await markPaymentSuccessful(
        tx_ref,
        reference || "chapa_ref",
      );
      if (!claimed) {
        return NextResponse.json(
          { message: "Already processed" },
          { status: 200 },
        );
      }
      if (needsRefund) {
        // Recorded and logged for an admin; no booking to confirm.
        return NextResponse.json({ status: "needs_refund" }, { status: 200 });
      }

      const updatedPayment = await prisma.payment.findUnique({
        where: { txRef: tx_ref },
        include: {
          rental: {
            include: {
              item: true,
              renter: true,
            },
          },
        },
      });

      if (updatedPayment?.rental?.renter) {
        try {
          await sendPaymentConfirmationEmail({
            email: updatedPayment.rental.renter.email,
            fullName: updatedPayment.rental.renter.fullName,
            rentalId: updatedPayment.rental.id,
            itemName: updatedPayment.rental.item.name,
            startDate: updatedPayment.rental.startDate,
            endDate: updatedPayment.rental.endDate,
            amount: updatedPayment.amount,
          });
        } catch (emailError) {
          logger.error(
            { err: emailError, tx_ref },
            "Confirmation email failed after successful payment",
          );
        }
      }

      return NextResponse.json({ status: "ok" }, { status: 200 });
    }

    if (
      event === "charge.failed" ||
      event === "charge.cancelled" ||
      event === "charge.expired" ||
      status === "failed" ||
      status === "cancelled" ||
      status === "expired"
    ) {
      if (payment.status === "PENDING") {
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: "FAILED",
            metadata: {
              failure_event: event,
              failure_status: status,
              failure_reason: body.reason || body.message || "Payment failed",
              chapa_reference: reference,
              failed_at: new Date().toISOString(),
            },
          },
        });

        if (payment.rental?.renter) {
          try {
            await sendPaymentFailedEmail({
              email: payment.rental.renter.email,
              fullName: payment.rental.renter.fullName,
              itemName: payment.rental.item?.name || "Unknown item",
              reason:
                body.reason || body.message || "Payment declined by the provider",
            });
          } catch (emailError) {
            logger.error(
              { err: emailError, tx_ref },
              "Payment failed email could not be sent; payment is marked FAILED",
            );
          }
        }
      }

      return NextResponse.json({ status: "ok" }, { status: 200 });
    }

    logger.info({ type: "webhook_ignored", event, status }, "Ignored webhook event");
    return NextResponse.json({ status: "ignored" }, { status: 200 });
  } catch (error) {
    // Database or network trouble is temporary. 500 makes Chapa retry, and
    // every step above is safe to run again.
    logger.error({ type: "webhook_error", err: error }, "Webhook processing error");
    return NextResponse.json({ status: "error" }, { status: 500 });
  }
}
