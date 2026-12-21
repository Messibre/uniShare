import { addMoney, type Money } from "@/lib/money";
import { isPastDeadline, PAID_STATUSES, type RentalStatus } from "./transitions";

type Row = {
  renterId: string;
  ownerId: string;
  status: RentalStatus;
  createdAt: string;
  holdExpiresAt?: string | null;
  totalPrice: Money;
};

const IN_PROGRESS: readonly RentalStatus[] = ["CONFIRMED", "ACTIVE", "OVERDUE"];
const PAID: readonly RentalStatus[] = PAID_STATUSES;

const waiting = (r: Row, status: RentalStatus, now: number) =>
  r.status === status && !isPastDeadline(r, now);

/** The renter's side only: what they booked, what waits on them, what they paid. */
export function renterStats(rentals: Row[], userId: string, now = Date.now()) {
  const mine = rentals.filter((r) => r.renterId === userId);
  return {
    active: mine.filter((r) => IN_PROGRESS.includes(r.status)).length,
    awaitingOwner: mine.filter((r) => waiting(r, "REQUESTED", now)).length,
    awaitingPayment: mine.filter((r) => waiting(r, "AWAITING_PAYMENT", now)).length,
    // Paid and not refunded: a cancelled booking's money goes back (C1).
    spent: addMoney(...mine.filter((r) => PAID.includes(r.status)).map((r) => r.totalPrice)),
  };
}

/** The owner's side only: requests to answer and bookings of their items. */
export function ownerStats(rentals: Row[], userId: string, now = Date.now()) {
  const mine = rentals.filter((r) => r.ownerId === userId);
  return {
    requests: mine.filter((r) => waiting(r, "REQUESTED", now)).length,
    active: mine.filter((r) => IN_PROGRESS.includes(r.status)).length,
  };
}
