import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyWebhookSignature } from "@/lib/chapa";
import { finalizePayment } from "@/lib/payment-utils";
import { sendPaymentFailedEmail } from "@/lib/email";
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
      // The body is only a hint: finalizePayment asks Chapa again and settles
      // in one transaction, so a replay or a race with the browser callback
      // changes nothing twice.
      const result = await finalizePayment(tx_ref);
      if (result.state === "pending") {
        // Chapa could not confirm the payment right now. 503 makes it retry.
        logger.error({ type: "webhook_verification_pending", tx_ref }, "Chapa could not confirm the payment yet");
        return NextResponse.json({ error: "Verification unavailable" }, { status: 503 });
      }
      if (result.state === "not_found") {
        return NextResponse.json({ error: "Payment not found" }, { status: 404 });
      }
      return NextResponse.json({ status: result.state }, { status: 200 });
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
