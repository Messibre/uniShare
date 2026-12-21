import type { Payment, Rental } from "@/lib/hooks/useRentals";
import { moneyEquals, rentalPrice } from "@/lib/money";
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
  if (refund) return { state: "refund_due", payment: refund };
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
  cancelled: "You cancelled the payment on Chapa.",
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

/** `days x price` when the stored total still matches the item's prices. */
export function priceBreakdown(
  rental: Pick<Rental, "startDate" | "endDate" | "totalPrice" | "item">,
) {
  if (!rental.item) return null;
  const days = Math.ceil(
    (Date.parse(rental.endDate) - Date.parse(rental.startDate)) / 86_400_000,
  );
  const { subtotal, deposit, total } = rentalPrice(rental.item, days);
  // The owner may have changed the price since the booking.
  if (!moneyEquals(total, rental.totalPrice)) return null;
  return { days, pricePerDay: rental.item.pricePerDay, subtotal, deposit };
}
