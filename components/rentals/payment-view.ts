import type { Payment, Rental } from "@/lib/hooks/useRentals";
import { moneyEquals, rentalPrice } from "@/lib/money";

// Must match UNPAID_RENTAL_TTL_MS in lib/rental-expiry.ts (server-only, it
// imports Prisma); tests/lib/payment-view.test.ts keeps them equal.
export const UNPAID_TTL_MS = 30 * 60 * 1000;

/** What the renter needs to know about paying for one rental. */
export type PaymentView =
  | { state: "paid"; payment: Payment }
  | { state: "refund_due"; payment: Payment }
  | { state: "not_paid"; deadline: Date }
  | { state: "waiting"; payment: Payment; deadline: Date }
  | { state: "failed"; payment: Payment; deadline: Date }
  // Not PENDING and no money taken: cancelled, expired, or created by an admin.
  | { state: "closed" };

export function paymentView(
  rental: Pick<Rental, "status" | "createdAt" | "payments">,
): PaymentView {
  const payments = [...(rental.payments ?? [])].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
  const paid = payments.find((p) => p.status === "SUCCESS");
  if (paid) return { state: "paid", payment: paid };
  const refund = payments.find((p) => p.status === "NEEDS_REFUND");
  if (refund) return { state: "refund_due", payment: refund };
  if (rental.status !== "PENDING") return { state: "closed" };

  // The expiry job spares a request while a checkout started in the last
  // 30 minutes is open, so an open checkout extends the deadline.
  const latest = payments[0];
  const startedAt = Math.max(
    Date.parse(rental.createdAt),
    latest?.status === "PENDING" ? Date.parse(latest.createdAt) : 0,
  );
  const deadline = new Date(startedAt + UNPAID_TTL_MS);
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

/** "18 minutes", or null once the deadline has passed. */
export function timeLeft(deadline: Date, now: number) {
  const ms = deadline.getTime() - now;
  if (ms <= 0) return null;
  const minutes = Math.ceil(ms / 60_000);
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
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
