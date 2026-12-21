import prisma from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma";
import { REQUEST_RESPONSE_MS, type RentalStatus } from "@/lib/rentals/transitions";
import { transitionRental } from "@/lib/rentals/write";

const BATCH_SIZE = 500;

const NOTES: Partial<Record<RentalStatus, string>> = {
  REQUESTED: "Expired: the owner did not answer within 24 hours",
  AWAITING_PAYMENT: "Expired: not paid within the hold",
};

/** Requests unanswered for 24 hours (B2) and holds past their time (B3). */
function dueWhere(now: Date): Prisma.RentalWhereInput {
  return {
    deletedAt: null,
    OR: [
      { status: "REQUESTED", createdAt: { lte: new Date(now.getTime() - REQUEST_RESPONSE_MS) } },
      {
        status: "AWAITING_PAYMENT",
        OR: [{ holdExpiresAt: { lte: now } }, { holdExpiresAt: null }],
        // A verified payment confirms the rental in the same transaction, so
        // this only spares rows an older code path left behind.
        payments: { none: { status: "SUCCESS" } },
      },
    ],
  };
}

type Due = { id: string; status: RentalStatus; itemId: string };

/** Moves one due rental to EXPIRED. A no-op if it moved on meanwhile. */
export function expireRental(rental: Due) {
  return prisma.$transaction((tx) =>
    transitionRental(tx, {
      rental,
      to: "EXPIRED",
      actor: "SYSTEM",
      note: NOTES[rental.status],
    }),
  );
}

/**
 * Expires every due request and hold, up to one batch per run. Safe to run
 * any number of times and alongside approvals and payments: each row moves
 * only if it is still in the state it was read in. Returns how many moved.
 */
export async function expireDueRentals({ now = new Date() }: { now?: Date } = {}) {
  const due = await prisma.rental.findMany({
    where: dueWhere(now),
    select: { id: true, status: true, itemId: true },
    orderBy: { createdAt: "asc" },
    take: BATCH_SIZE,
  });
  let expired = 0;
  for (const rental of due) {
    if (await expireRental(rental)) expired += 1;
  }
  return expired;
}
