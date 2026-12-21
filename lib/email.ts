import { Resend } from "resend";
import { logger } from "./logger";
import { formatMoney, toMoney, type Money } from "./money";

let resendClient: Resend | null = null;

// Created on first send so importing this module never requires the API key
function getResend() {
  if (!resendClient) resendClient = new Resend(process.env.RESEND_API_KEY);
  return resendClient;
}

const FROM_EMAIL = process.env.EMAIL_FROM || "noreply@unishare.com";

// Only skip real delivery when there is no API key to send with
const isDev =
  process.env.NODE_ENV === "development" && !process.env.RESEND_API_KEY;

interface EmailParams {
  to: string;
  subject: string;
  html: string;
}

async function sendEmail({ to, subject, html }: EmailParams) {
  if (isDev) {
    logger.info(
      { to, subject, htmlPreview: html.substring(0, 200) },
      "[DEV] Email would be sent",
    );
    return;
  }

  try {
    const { error } = await getResend().emails.send({
      from: FROM_EMAIL,
      to,
      subject,
      html,
    });
    if (error) throw new Error(error.message);
  } catch (error) {
    logger.error({ err: error, to, subject }, "Failed to send email");
    throw error;
  }
}

export async function sendPaymentConfirmationEmail({
  email,
  fullName,
  rentalId,
  itemName,
  startDate,
  endDate,
  amount,
  rent,
  deposit,
}: {
  email: string;
  fullName: string;
  rentalId: string;
  itemName: string;
  startDate: Date;
  endDate: Date;
  amount: Money;
  /** The two parts of amount (F1), when known. */
  rent?: Money;
  deposit?: Money;
}) {
  const subject = `UniShare - Rental Confirmed: ${itemName}`;

  const startFormatted = startDate.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const endFormatted = endDate.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; }
          h1 { color: #2563eb; }
          .card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 20px 0; }
          .highlight { font-weight: bold; color: #2563eb; }
        </style>
      </head>
      <body>
        <h1>Payment Confirmed</h1>
        <p>Hi ${fullName},</p>
        <p>Your payment has been successfully processed. Your rental is now <strong>CONFIRMED</strong>!</p>

        <div class="card">
          <h3>Rental Details</h3>
          <p><strong>Item:</strong> ${itemName}</p>
          <p><strong>Dates:</strong> ${startFormatted} → ${endFormatted}</p>
          ${rent != null ? `<p><strong>Rent:</strong> ${formatMoney(rent)}</p>` : ""}
          ${deposit != null && toMoney(deposit) > 0 ? `<p><strong>Refundable deposit:</strong> ${formatMoney(deposit)}</p>` : ""}
          <p><strong>Total Paid:</strong> ${formatMoney(amount)}</p>
          <p><strong>Rental ID:</strong> ${rentalId}</p>
        </div>

        <h3>What's Next?</h3>
        <ol>
          <li>The owner will prepare your item for pickup.</li>
          <li>Coordinate with the owner for pickup/delivery.</li>
          <li>Enjoy your rental!</li>
        </ol>

        <p>
          <a href="${process.env.APP_BASE_URL}/dashboard" style="background: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
            View My Rentals
          </a>
        </p>

        <p style="color: #6b7280; font-size: 14px; margin-top: 40px;">
          This is an automated message from UniShare. If you didn't make this payment, please contact us immediately.
        </p>
      </body>
    </html>
  `;

  await sendEmail({
    to: email,
    subject,
    html,
  });
}

/**
 * A payment arrived after the hold ended, or for a rental that could no
 * longer use it: nothing is booked and the whole amount is owed back (F5).
 */
export async function sendPaymentRefundOwedEmail({
  email,
  fullName,
  rentalId,
  itemName,
  amount,
}: {
  email: string;
  fullName: string;
  rentalId: string;
  itemName: string;
  amount: Money;
}) {
  const subject = `UniShare - Payment received, not booked: ${itemName}`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; }
          .card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 20px 0; }
        </style>
      </head>
      <body>
        <h1>Payment received, rental not booked</h1>
        <p>Hi ${fullName},</p>
        <p>We received your payment for <strong>${itemName}</strong>, but the time to pay had ended or the request was no longer open, so the rental is not booked.</p>

        <div class="card">
          <p><strong>Amount received:</strong> ${formatMoney(amount)}</p>
          <p><strong>Rental ID:</strong> ${rentalId}</p>
        </div>

        <p>We owe you a full refund of ${formatMoney(amount)}. An admin sends refunds by hand, and we will email you when it is sent.</p>

        <p>
          <a href="${process.env.APP_BASE_URL}/rentals/${rentalId}" style="background: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
            View the rental
          </a>
        </p>
      </body>
    </html>
  `;

  await sendEmail({ to: email, subject, html });
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Text typed by a person (a name, a reference), made safe inside HTML. */
function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/**
 * An admin sent a refund by hand and marked it sent (N1, F5): the amount
 * and the transfer's reference, so the borrower can find it.
 */
export async function sendRefundSentEmail({
  email,
  fullName,
  rentalId,
  itemName,
  amount,
  reference,
}: {
  email: string;
  fullName: string;
  rentalId: string;
  itemName: string;
  amount: Money;
  reference: string;
}) {
  const subject = `UniShare - Refund sent: ${itemName}`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; }
          .card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 20px 0; }
        </style>
      </head>
      <body>
        <h1>Refund sent</h1>
        <p>Hi ${escapeHtml(fullName)},</p>
        <p>We sent your refund for <strong>${escapeHtml(itemName)}</strong>.</p>

        <div class="card">
          <p><strong>Amount:</strong> ${formatMoney(amount)}</p>
          <p><strong>Transfer reference:</strong> ${escapeHtml(reference)}</p>
          <p><strong>Rental ID:</strong> ${rentalId}</p>
        </div>

        <p>It can take a day or two to show in your account. If it has not arrived by then, reply with the reference above.</p>

        <p>
          <a href="${process.env.APP_BASE_URL}/rentals/${rentalId}" style="background: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
            View the rental
          </a>
        </p>
      </body>
    </html>
  `;

  await sendEmail({ to: email, subject, html });
}

export async function sendPaymentFailedEmail({
  email,
  fullName,
  itemName,
  reason,
}: {
  email: string;
  fullName: string;
  itemName: string;
  reason?: string;
}) {
  const subject = `UniShare - Payment Failed: ${itemName}`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; }
          h1 { color: #dc2626; }
          .card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 20px 0; }
        </style>
      </head>
      <body>
        <h1>Payment Failed</h1>
        <p>Hi ${fullName},</p>
        <p>Your payment for <strong>${itemName}</strong> was not successful.</p>

        ${reason ? `<p><strong>Reason:</strong> ${reason}</p>` : ""}

        <p>Don't worry – you can try again by going to your dashboard.</p>

        <p>
          <a href="${process.env.APP_BASE_URL}/dashboard" style="background: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
            Return to Dashboard
          </a>
        </p>
      </body>
    </html>
  `;

  await sendEmail({
    to: email,
    subject,
    html,
  });
}

export async function sendPasswordResetEmail({
  email,
  fullName,
  resetLink,
}: {
  email: string;
  fullName: string;
  resetLink: string;
}) {
  const subject = "Reset Your UniShare Password";

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; }
          h1 { color: #FF6347; }
          .card { border: 1px solid #e5e7eb; border-radius: 8px; padding: 20px; margin: 20px 0; }
          .btn { background: #FF6347; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; }
        </style>
      </head>
      <body>
        <h1>Reset Your Password</h1>
        <p>Hi ${fullName},</p>
        <p>We received a request to reset your password for your UniShare account.</p>
        <div class="card">
          <p>Click the button below to reset your password. This link expires in 1 hour.</p>
          <a href="${resetLink}" class="btn">Reset Password</a>
        </div>
        <p>If you didn't request this, please ignore this email.</p>
        <p style="color: #6b7280; font-size: 14px; margin-top: 40px;">
          This is an automated message from UniShare.
        </p>
      </body>
    </html>
  `;

  await sendEmail({ to: email, subject, html });
}
