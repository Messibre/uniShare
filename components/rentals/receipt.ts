// The money of one rental as a receipt: what it costs, what was paid, what
// went back, and what the owner earns.

import type { Rental } from "@/lib/hooks/useRentals";
import { addMoney, formatMoney } from "@/lib/money";
import { formatDateTime, pluralize } from "@/lib/utils/format";
import { failureReason, ownerShare, paymentView, priceOf, shortRef } from "./payment-view";
import { isOver, refundOf, type Turn } from "./turn";

export type Line = {
  label: string;
  /** Second line: when, how, or a reference. */
  detail?: string;
  amount?: number;
  total?: boolean;
};

export type Part = { title: string; lines: Line[]; note?: string };

export function receiptOf(rental: Rental, { viewer, stage }: Pick<Turn, "viewer" | "stage">): Part[] {
  const price = priceOf(rental);
  const parts: Part[] = [];

  parts.push({
    title: "Price",
    lines: [
      ...(price.rent === null
        ? []
        : [
            {
              label:
                price.pricePerDay === null
                  ? `Rent, ${pluralize(price.days, "day")}`
                  : `Rent, ${pluralize(price.days, "day")} at ${formatMoney(price.pricePerDay)}`,
              amount: price.rent,
            },
          ]),
      ...(price.deposit ? [{ label: "Deposit", amount: price.deposit }] : []),
      { label: "Total", amount: price.total, total: true },
    ],
    note:
      price.rent === null
        ? "The owner changed the price after this request, so only the total is shown."
        : undefined,
  });

  parts.push(paymentPart(rental, { viewer, stage }));

  const earnings = earningsPart(rental, { viewer, stage }, price.rent);
  if (earnings) parts.push(earnings);
  return parts;
}

function paymentPart(rental: Rental, { viewer, stage }: Pick<Turn, "viewer" | "stage">): Part {
  const you = viewer === "RENTER";
  const view = paymentView(rental);
  const title = "Payment";

  if (view.state === "paid" || view.state === "refund_due") {
    const { payment } = view;
    const refund = refundOf(rental);
    const payments = [
      payment,
      ...(rental.payments ?? []).filter((p) => p.status === "NEEDS_REFUND" && p !== payment),
    ];
    const lines: Line[] = [
      ...payments.map((p, i) => ({
        label: i === 0 ? "Paid through Chapa" : "Extra payment, not used",
        detail: `${formatDateTime(p.updatedAt)}, ref ${shortRef(p)}`,
        amount: p.amount,
      })),
      ...refundLines(rental, you),
    ];
    return { title, lines, note: moneyNote(rental, { viewer, stage }, refund) };
  }

  // A payment of the wrong amount, while the days are still held.
  if (rental.payments?.some((p) => p.status === "NEEDS_REFUND")) {
    return {
      title,
      lines: refundLines(rental, you),
      note: "A payment did not match the price, so nothing is booked with it.",
    };
  }

  switch (view.state) {
    case "awaiting_approval":
      return {
        title,
        lines: [],
        note:
          stage === "REQUESTED"
            ? you
              ? "Nothing to pay yet. Payment comes after the owner says yes."
              : "Nothing to pay yet. The renter pays after a yes."
            : "Nothing was paid.",
      };
    case "waiting":
      return {
        title,
        lines: [
          {
            label: "Checkout opened, not finished",
            detail: `${formatDateTime(view.payment.createdAt)}, ref ${shortRef(view.payment)}`,
          },
        ],
        note: "No payment has arrived yet.",
      };
    case "failed":
      return {
        title,
        lines: [
          {
            label: "Payment failed",
            detail: `${formatDateTime(view.payment.updatedAt)}, ref ${shortRef(view.payment)}`,
          },
        ],
        note: `${failureReason(view.payment)} ${you ? "You were not charged." : "The renter was not charged."}`,
      };
    case "not_paid":
      return {
        title,
        lines: [],
        note: you
          ? "Not paid yet. You pay rent and deposit together."
          : "Not paid yet. The renter pays rent and deposit together.",
      };
    case "closed":
      return { title, lines: [], note: isOver(stage) ? "Nothing was paid." : "No payment is recorded." };
  }
}

/** Every refund on its own line: there is one for each payment that goes back. */
function refundLines(rental: Rental, you: boolean): Line[] {
  const to = you ? "you" : "the renter";
  const recorded = rental.refunds ?? [];
  if (recorded.length === 0) {
    const refund = refundOf(rental);
    return refund ? [{ label: `Refund owed to ${to}`, amount: -refund.amount }] : [];
  }
  return recorded.map(({ status, sentAt, amount }) => ({
    label: status === "SENT" ? `Refund sent to ${to}` : `Refund owed to ${to}`,
    detail: status === "SENT" && sentAt ? formatDateTime(sentAt) : undefined,
    amount: -amount,
  }));
}

function moneyNote(
  rental: Rental,
  { viewer, stage }: Pick<Turn, "viewer" | "stage">,
  refund: { sent: boolean } | null,
) {
  if (refund) return refund.sent ? undefined : "Our team sends refunds by hand.";
  if (stage === "COMPLETED" || !priceOf(rental).deposit) return undefined;
  const to = viewer === "RENTER" ? "you" : "the renter";
  return `UniShare holds this money. The deposit goes back to ${to} when both sides say the item is fine.`;
}

function earningsPart(
  rental: Rental,
  { viewer, stage }: Pick<Turn, "viewer" | "stage">,
  rent: number | null,
): Part | null {
  // Platform items pay no commission and no payout (F3).
  if (viewer !== "OWNER" || rent === null) return null;
  if (isOver(stage) && stage !== "COMPLETED") return null;
  const { commission, earns } = ownerShare(rent);
  const kept = rental.depositToLender ?? 0;
  return {
    title: "What you earn",
    lines: [
      { label: "Rent", amount: rent },
      { label: "UniShare's 10%", amount: -commission },
      ...(kept > 0 ? [{ label: "From the deposit", amount: kept }] : []),
      { label: "You earn", amount: addMoney(earns, kept), total: true },
    ],
    note:
      stage === "COMPLETED"
        ? "Our team sends it by hand in a weekly payout."
        : "You earn it when the rental is complete.",
  };
}
