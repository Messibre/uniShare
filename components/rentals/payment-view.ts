import { COMMISSION_BASIS_POINTS } from "@/lib/commission";
import type { Payment, Rental } from "@/lib/hooks/useRentals";
import { addMoney, multiplyMoney, percentOf, rentAndDeposit } from "@/lib/money";
import { respondBy } from "@/lib/rentals/transitions";

/** What the renter needs to know about paying for one rental. */
export type PaymentView =
  | { state: "paid"; payment: Payment }
  | { state: "refund_due"; payment: Payment }
  // Requested; the owner has until `deadline` to answer.
  | { state: "awaiting_approval"; deadline: Date }
  // Approved: the dates are held until `deadline`.
  | { state: "not_paid"; deadline: Date }
  | { state: "waiting"; payment: Payment; deadline: Date }
  | { state: "failed"; payment: Payment; deadline: Date }
  // No hold and no money taken: declined, withdrawn, expired or cancelled.
  | { state: "closed" };

export function paymentView(
  rental: Pick<Rental, "status" | "createdAt" | "holdExpiresAt" | "payments">,
): PaymentView {
  const payments = [...(rental.payments ?? [])].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
  const paid = payments.find((p) => p.status === "SUCCESS");
  if (paid) return { state: "paid", payment: paid };
  const refund = payments.find((p) => p.status === "NEEDS_REFUND");
  // While the days are still held, the renter can pay again.
  if (refund && rental.status !== "AWAITING_PAYMENT") return { state: "refund_due", payment: refund };
  if (rental.status === "REQUESTED") {
    return { state: "awaiting_approval", deadline: respondBy(rental.createdAt) };
  }
  if (rental.status !== "AWAITING_PAYMENT") return { state: "closed" };

  // A hold always has an end; a missing one counts as already over.
  const deadline = new Date(rental.holdExpiresAt ?? 0);
  const latest = payments[0];
  if (latest?.status === "PENDING") return { state: "waiting", payment: latest, deadline };
  if (latest?.status === "FAILED") return { state: "failed", payment: latest, deadline };
  return { state: "not_paid", deadline };
}

const FAILURE_REASONS: Record<string, string> = {
  cancelled: "The payment was cancelled on Chapa.",
  failed: "Chapa could not take the payment.",
};

export function failureReason(payment: Payment) {
  return (
    FAILURE_REASONS[payment.metadata?.failure_status ?? ""] ??
    "The checkout was not completed."
  );
}

/** Last 6 characters of the Chapa reference: enough to quote to support. */
export function shortRef(payment: Payment) {
  return payment.txRef.slice(-6);
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** "18 minutes" or "9 hours 5 minutes", or null once the deadline has passed. */
export function timeLeft(deadline: Date, now: number) {
  const ms = deadline.getTime() - now;
  if (ms <= 0) return null;
  const total = Math.ceil(ms / 60_000);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return plural(minutes, "minute");
  return minutes === 0 ? plural(hours, "hour") : `${plural(hours, "hour")} ${plural(minutes, "minute")}`;
}

export type Price = {
  days: number;
  /** Null when the price per day is no longer known. */
  pricePerDay: number | null;
  rent: number | null;
  deposit: number | null;
  total: number;
};

/**
 * What the rental costs. A payment stored its own rent and deposit, so those
 * win; before payment they come from the item's prices, as long as those
 * still add up to the total the renter was shown.
 */
export function priceOf(
  rental: Pick<Rental, "startDate" | "endDate" | "totalPrice" | "item" | "payments">,
): Price {
  const days = Math.max(
    1,
    Math.ceil((Date.parse(rental.endDate) - Date.parse(rental.startDate)) / 86_400_000),
  );
  const total = rental.totalPrice;
  const paid = rental.payments?.find(
    (p) => (p.status === "SUCCESS" || p.status === "NEEDS_REFUND") && p.rentAmount != null,
  );
  const parts = paid
    ? { rent: paid.rentAmount!, deposit: paid.depositAmount ?? 0 }
    : rental.item
      ? rentAndDeposit({
          startDate: new Date(rental.startDate),
          endDate: new Date(rental.endDate),
          totalPrice: total,
          item: rental.item,
        })
      : null;
  if (!parts) return { days, pricePerDay: null, rent: null, deposit: null, total };
  const perDay = rental.item?.pricePerDay ?? null;
  const known = perDay !== null && multiplyMoney(perDay, days) === parts.rent;
  return { days, pricePerDay: known ? perDay : null, ...parts, total };
}

/** What the owner earns from a completed rental's rent, after the commission. */
export function ownerShare(rent: number) {
  const commission = percentOf(rent, COMMISSION_BASIS_POINTS);
  return { commission, earns: addMoney(rent, -commission) };
}
