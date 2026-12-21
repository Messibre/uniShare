import prisma from "@/lib/prisma";
import { expireRental } from "@/lib/rental-expiry";
import { isListingRequestable } from "@/lib/items";
import { settleCancellation } from "@/lib/settlement/settle";
import { CONFLICT_MESSAGES, findConflict } from "./availability";
import {
  actorFor,
  canTransition,
  hasStarted,
  holdExpiry,
  isPastDeadline,
  RENTAL_STATUSES,
  type UserAction,
} from "./transitions";
import { isOverlapViolation, lockItem, transitionRental } from "./write";

export type User = { id: string; role: string };
export type Failure = { ok: false; status: 400 | 403 | 404 | 409; error: string };
export type Rental = NonNullable<Awaited<ReturnType<typeof readRental>>>;

export type ActionResult = { ok: true; rental: Rental } | Failure;

export const fail = (status: Failure["status"], error: string): Failure => ({
  ok: false,
  status,
  error,
});

export function readRental(id: string) {
  return prisma.rental.findUnique({
    where: { id },
    include: { item: true, disputes: { select: { kind: true, status: true } } },
  });
}

/** The result of a move: the rental as it is now, or why it did not happen. */
export async function finish(rentalId: string, moved: boolean | Failure): Promise<ActionResult> {
  if (moved === false) {
    return fail(409, "This rental was changed by someone else. Reload and try again.");
  }
  if (moved !== true) return moved;
  const updated = await readRental(rentalId);
  return updated ? { ok: true, rental: updated } : fail(404, "Rental not found");
}

/**
 * A person asks to move a rental to `to`: approve, decline, withdraw,
 * cancel, pick up or return. The transition table decides who may; this adds
 * each move's own preconditions and side effects.
 */
export async function changeRentalStatus({
  rentalId,
  user,
  to,
  note,
  now = new Date(),
}: {
  rentalId: string;
  user: User;
  to: UserAction;
  note?: string;
  now?: Date;
}): Promise<ActionResult> {
  const rental = await readRental(rentalId);
  if (!rental || rental.deletedAt) return fail(404, "Rental not found");

  const actor = actorFor(rental, user);
  if (!actor) return fail(403, "Not authorized to update this rental");

  // A request or hold past its deadline is expired, whatever the job did.
  if (isPastDeadline(rental, now)) {
    await expireRental(rental);
    return fail(
      409,
      rental.status === "REQUESTED"
        ? "This request expired: the owner did not answer within 24 hours."
        : "The time to pay for this booking ran out.",
    );
  }

  if (!canTransition(rental.status, to, actor)) {
    // 403 when this role can never make the move, 400 when not from here.
    const ever = RENTAL_STATUSES.some((from) => canTransition(from, to, actor));
    return fail(ever ? 400 : 403, `Invalid status transition: ${rental.status} → ${to}`);
  }

  const move = { rental, to, actor, actorId: user.id, note };
  let moved: boolean | Failure;
  if (to === "AWAITING_PAYMENT") {
    moved = await approve(rental, move, now);
  } else {
    if (to === "ACTIVE" && !hasStarted(rental, now)) {
      return fail(400, "The item can't be picked up before its start date");
    }
    moved = await prisma.$transaction(async (tx) => {
      const ok = await transitionRental(tx, {
        ...move,
        data:
          to === "RETURN_PENDING"
            ? { returnedAt: now }
            : to === "ACTIVE"
              ? { handoverAt: now }
              : undefined,
      });
      // A paid booking cancelled before the handover is refunded in full (C1).
      if (ok && to === "CANCELLED") await settleCancellation(tx, rental.id);
      return ok;
    });
  }
  return finish(rentalId, moved);
}

/**
 * Holds the dates for ten hours (B3) if they are still free. The item lock
 * serialises approvals and admin blocks for one item; rentals_no_overlap
 * refuses an overlapping hold even if that lock is ever skipped.
 */
async function approve(
  rental: Rental,
  move: Parameters<typeof transitionRental>[1],
  now: Date,
): Promise<boolean | Failure> {
  if (rental.startDate <= now) {
    return fail(409, "The start date has passed. The renter needs to request new dates.");
  }
  // A hold on a paused listing could not be paid for (payments/initialize).
  if (
    !isListingRequestable(rental.item) ||
    rental.item.status === "MAINTENANCE" ||
    rental.item.status === "REMOVED"
  ) {
    return fail(409, "This item is no longer available to rent.");
  }
  try {
    return await prisma.$transaction(async (tx) => {
      await lockItem(tx, rental.itemId);
      // Holds whose time ran out still count for rentals_no_overlap until
      // they are EXPIRED, so expire the ones in the way first.
      const stale = await tx.rental.findMany({
        where: {
          itemId: rental.itemId,
          status: "AWAITING_PAYMENT",
          holdExpiresAt: { lte: now },
          startDate: { lt: rental.endDate },
          endDate: { gt: rental.startDate },
        },
        select: { id: true, status: true, itemId: true },
      });
      for (const hold of stale) {
        await transitionRental(tx, {
          rental: hold,
          to: "EXPIRED",
          actor: "SYSTEM",
          note: "Expired: not paid within the hold",
        });
      }
      const conflict = await findConflict(tx, {
        itemId: rental.itemId,
        start: rental.startDate,
        end: rental.endDate,
        now,
        ignoreRentalId: rental.id,
      });
      if (conflict) return fail(409, CONFLICT_MESSAGES[conflict]);
      return transitionRental(tx, {
        ...move,
        note: move.note ?? "Approved: dates held for payment",
        data: { holdExpiresAt: holdExpiry(now, rental.startDate) },
      });
    });
  } catch (error) {
    if (isOverlapViolation(error)) return fail(409, CONFLICT_MESSAGES.booked);
    throw error;
  }
}
