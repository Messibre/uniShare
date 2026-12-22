import { Resend } from "resend";
import { logger } from "./logger";
import { formatDateRange } from "./utils/format";
import { formatMoney, toMoney, type Money } from "./money";
import { SITE_URL, SUPPORT_EMAIL } from "./site";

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

interface Letter {
  title: string;
  fullName: string;
  /** Plain text. Everything here is escaped. */
  before: string[];
  facts?: [label: string, value: string][];
  after?: string[];
  action: { label: string; href: string };
  footer: string;
}

/**
 * Every email in the site's look. Styles are inline and the page is one
 * column, because mail apps drop <style> and most people read this on a phone.
 */
function letter({ title, fullName, before, facts = [], after = [], action, footer }: Letter) {
  const p = (text: string) => `<p style="margin: 0 0 16px;">${escapeHtml(text)}</p>`;
  const rows = facts
    .map(
      ([label, value]) =>
        `<p style="margin: 0; padding: 10px 0; border-top: 1px solid #dcdcd7;"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`,
    )
    .join("");
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin: 0; padding: 32px 20px; background: #fafaf8; color: #131313; font: 16px/1.5 Inter, Arial, sans-serif;">
    <div style="max-width: 520px; margin: 0 auto;">
      <p style="margin: 0 0 32px; font-weight: 600;">
        <img src="${SITE_URL}/icon-192.png" width="32" height="32" alt="" style="vertical-align: middle; border-radius: 8px;" />&nbsp; UniShare
      </p>
      <h1 style="margin: 0 0 16px; font-size: 26px; line-height: 1.2; font-weight: 600;">${escapeHtml(title)}</h1>
      ${p(`Hi ${fullName},`)}
      ${before.map(p).join("\n      ")}
      ${rows && `<div style="margin: 24px 0; border-bottom: 1px solid #dcdcd7;">${rows}</div>`}
      ${after.map(p).join("\n      ")}
      <p style="margin: 28px 0 32px;">
        <a href="${escapeHtml(action.href)}" style="display: inline-block; padding: 12px 20px; border-radius: 8px; background: #ff7a00; color: #131313; font-weight: 600; text-decoration: none;">${escapeHtml(action.label)}</a>
      </p>
      <p style="margin: 0; font-size: 14px; color: #5c5c58;">${escapeHtml(footer)}</p>
    </div>
  </body>
</html>`;
}

const HELP = `Questions? Write to ${SUPPORT_EMAIL}.`;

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
  await sendEmail({
    to: email,
    subject: `Paid and booked: ${itemName}`,
    html: letter({
      title: "Paid and booked",
      fullName,
      before: [`We got your payment. ${itemName} is yours for these days.`],
      facts: [
        ["Item", itemName],
        ["Dates", formatDateRange(startDate, endDate)],
        ...(rent != null ? [["Rent", formatMoney(rent)] as [string, string]] : []),
        ...(deposit != null && toMoney(deposit) > 0
          ? [["Refundable deposit", formatMoney(deposit)] as [string, string]]
          : []),
        ["Total paid", formatMoney(amount)],
        ["Rental ID", rentalId],
      ],
      after: [
        "The rental page now shows how to reach the owner. Agree on a time to meet at the campus.",
        "Look at the item before you take it.",
      ],
      action: { label: "Open the rental", href: `${SITE_URL}/rentals/${rentalId}` },
      footer: `If you did not make this payment, write to ${SUPPORT_EMAIL}.`,
    }),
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
  await sendEmail({
    to: email,
    subject: `Payment received, not booked: ${itemName}`,
    html: letter({
      title: "Payment received, rental not booked",
      fullName,
      before: [
        `We got your payment for ${itemName}, but the time to pay had ended or the request was no longer open. The rental is not booked.`,
      ],
      facts: [
        ["Amount received", formatMoney(amount)],
        ["Rental ID", rentalId],
      ],
      after: [
        `We owe you a full refund of ${formatMoney(amount)}. An admin sends refunds by hand. We will email you when it is sent.`,
      ],
      action: { label: "Open the rental", href: `${SITE_URL}/rentals/${rentalId}` },
      footer: HELP,
    }),
  });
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
  await sendEmail({
    to: email,
    subject: `Refund sent: ${itemName}`,
    html: letter({
      title: "Refund sent",
      fullName,
      before: [`We sent your refund for ${itemName}.`],
      facts: [
        ["Amount", formatMoney(amount)],
        ["Transfer reference", reference],
        ["Rental ID", rentalId],
      ],
      after: [
        `It can take a day or two to show in your account. If it has not arrived by then, write to ${SUPPORT_EMAIL} with the reference.`,
      ],
      action: { label: "Open the rental", href: `${SITE_URL}/rentals/${rentalId}` },
      footer: HELP,
    }),
  });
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
  await sendEmail({
    to: email,
    subject: `Payment did not go through: ${itemName}`,
    html: letter({
      title: "Payment did not go through",
      fullName,
      before: [`Your payment for ${itemName} did not go through. The item is not booked yet.`],
      facts: reason ? [["Reason", reason]] : [],
      after: ["If the time to pay has not ended, you can try again from your dashboard."],
      action: { label: "Open your dashboard", href: `${SITE_URL}/dashboard` },
      footer: HELP,
    }),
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
  await sendEmail({
    to: email,
    subject: "Set a new UniShare password",
    html: letter({
      title: "Set a new password",
      fullName,
      before: [
        "Someone asked to reset the password of your UniShare account. This link works once, for 1 hour.",
      ],
      action: { label: "Set a new password", href: resetLink },
      footer:
        "If this was not you, ignore this email. Your password stays the same.",
    }),
  });
}
