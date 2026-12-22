// The one place that turns database states into words and colours. People see
// "renter" and "owner" everywhere, never the raw enum.

import type { ListingStatus } from "@/lib/generated/prisma";
import type { RentalStatus } from "./transitions";

/** waiting: someone must act soon. good: going well. problem: needs help. closed: over. */
export type Tone = "waiting" | "good" | "problem" | "closed";

export const RENTAL_STATUS: Record<RentalStatus, { label: string; tone: Tone }> = {
  REQUESTED: { label: "Waiting for approval", tone: "waiting" },
  AWAITING_PAYMENT: { label: "Waiting for payment", tone: "waiting" },
  CONFIRMED: { label: "Paid and booked", tone: "good" },
  ACTIVE: { label: "On rent", tone: "good" },
  RETURN_PENDING: { label: "Returned, checking", tone: "waiting" },
  COMPLETED: { label: "Completed", tone: "closed" },
  DECLINED: { label: "Declined", tone: "closed" },
  EXPIRED: { label: "Expired", tone: "closed" },
  WITHDRAWN: { label: "Withdrawn", tone: "closed" },
  CANCELLED: { label: "Cancelled", tone: "closed" },
  OVERDUE: { label: "Overdue", tone: "problem" },
  DISPUTED: { label: "With an admin", tone: "problem" },
};

export function rentalStatus(status: string): { label: string; tone: Tone } {
  return RENTAL_STATUS[status as RentalStatus] ?? { label: status, tone: "closed" };
}

export const LISTING_STATUS: Record<ListingStatus, { label: string; tone: Tone }> = {
  PUBLISHED: { label: "Published", tone: "good" },
  PAUSED: { label: "Paused", tone: "waiting" },
  WITHDRAWN: { label: "Withdrawn", tone: "closed" },
  REMOVED: { label: "Removed", tone: "closed" },
};

export function listingStatus(status: string): { label: string; tone: Tone } {
  return LISTING_STATUS[status as ListingStatus] ?? { label: status, tone: "closed" };
}
