// What either side reports about a paid rental beyond a plain status move:
// an objection to the handover, a no-show, the returned item's condition, an
// item that never came back. Each may open a dispute for an admin.

import prisma from "@/lib/prisma";
import { fail, finish, readRental, type ActionResult, type Failure, type Rental, type User } from "./actions";
import { CONFLICT_MESSAGES, findConflict } from "./availability";
import { escalateSilentReturn } from "./deadlines";
import { settleCompletion } from "@/lib/settlement/settle";
import { openDispute } from "./disputes";
import {
  actorFor,
  canObjectToHandover,
  conditionDueBy,
  hasStarted,
  owesCondition,
  startOfUtcDay,
  type Actor,
} from "./transitions";
import { isOverlapViolation, lockItem } from "./write";

const day = (d: Date) => d.toISOString().slice(0, 10);
const side = (actor: Actor) => (actor === "RENTER" ? "the renter" : "the owner");

async function loadAs(
  rentalId: string,
  user: User,
): Promise<{ rental: Rental; actor: Actor } | Failure> {
  const rental = await readRental(rentalId);
  if (!rental || rental.deletedAt) return fail(404, "Rental not found");
  const actor = actorFor(rental, user);
  if (!actor) return fail(403, "Not authorized to update this rental");
  return { rental, actor };
}

/** The renter objects to the handover within 24 hours of it (H1). */
export async function objectToHandover({
  rentalId,
  user,
  note,
  now = new Date(),
}: {
  rentalId: string;
  user: User;
  note: string;
  now?: Date;
}): Promise<ActionResult> {
  const found = await loadAs(rentalId, user);
  if ("ok" in found) return found;
  const { rental, actor } = found;
  if (actor !== "RENTER") return fail(403, "Only the renter can object to the handover");
  if (!canObjectToHandover(rental, now)) {
    return fail(409, "This handover can no longer be objected to: the 24 hours have passed, or an admin already decided.");
  }
  const moved = await prisma.$transaction((tx) =>
    openDispute(tx, { rental, kind: "HANDOVER", actor, actorId: user.id, notes: note }),
  );
  return finish(rentalId, moved);
}

/**
 * Either side reports that the other did not come to the handover (C4). The
 * first time, the reporter picks a new start day and the rental keeps its
 * length, so its price stands. A second no-show goes to an admin. Nothing is
 * forfeited either way.
 */
export async function reportNoShow({
  rentalId,
  user,
  newStartDate,
  note,
  now = new Date(),
}: {
  rentalId: string;
  user: User;
  newStartDate?: Date;
  note?: string;
  now?: Date;
}): Promise<ActionResult> {
  const found = await loadAs(rentalId, user);
  if ("ok" in found) return found;
  const { rental, actor } = found;
  if (actor !== "RENTER" && actor !== "OWNER") {
    return fail(403, "Only the renter or the owner can report a no-show");
  }
  if (rental.status !== "CONFIRMED" || !hasStarted(rental, now)) {
    return fail(409, "A no-show can be reported for a paid booking from its start day until the handover.");
  }

  if (rental.rescheduledAt) {
    const moved = await prisma.$transaction((tx) =>
      openDispute(tx, {
        rental,
        kind: "NO_SHOW",
        actor,
        actorId: user.id,
        notes: note || `Reported by ${side(actor)} after the one reschedule`,
      }),
    );
    return finish(rentalId, moved);
  }

  if (!newStartDate) {
    return fail(400, "Pick new dates. One reschedule is allowed before an admin steps in.");
  }
  const start = startOfUtcDay(newStartDate);
  if (start <= now) return fail(400, "The new start date must be after today.");
  const end = new Date(start.getTime() + (rental.endDate.getTime() - rental.startDate.getTime()));

  try {
    const moved = await prisma.$transaction(async (tx): Promise<boolean | Failure> => {
      await lockItem(tx, rental.itemId);
      const conflict = await findConflict(tx, {
        itemId: rental.itemId,
        start,
        end,
        now,
        ignoreRentalId: rental.id,
      });
      if (conflict) return fail(409, CONFLICT_MESSAGES[conflict]);
      const { count } = await tx.rental.updateMany({
        where: { id: rental.id, status: "CONFIRMED", rescheduledAt: null },
        data: { startDate: start, endDate: end, rescheduledAt: now },
      });
      if (count === 0) return false;
      // Not a status change, but the timeline should show it.
      await tx.rentalStatusLog.create({
        data: {
          rentalId: rental.id,
          oldStatus: "CONFIRMED",
          newStatus: "CONFIRMED",
          actorId: user.id,
          note:
            `No-show reported by ${side(actor)}. Rescheduled from ${day(rental.startDate)} to ${day(start)}.` +
            (note ? ` ${note}` : ""),
        },
      });
      return true;
    });
    return finish(rentalId, moved);
  } catch (error) {
    // rentals_no_overlap: someone took the dates between our check and write.
    if (isOverlapViolation(error)) return fail(409, CONFLICT_MESSAGES.booked);
    throw error;
  }
}

/**
 * One side's verdict on the returned item (H5). Both OK decides a full
 * deposit refund and completes the rental; a problem opens a dispute. Past the 24 hours the return
 * goes to an admin instead, whatever the job did: silence is never consent.
 */
export async function confirmCondition({
  rentalId,
  user,
  verdict,
  note,
  photoUrl,
  now = new Date(),
}: {
  rentalId: string;
  user: User;
  verdict: "OK" | "PROBLEM";
  note?: string;
  photoUrl?: string;
  now?: Date;
}): Promise<ActionResult> {
  const found = await loadAs(rentalId, user);
  if ("ok" in found) return found;
  const { rental, actor } = found;
  if (actor !== "RENTER" && actor !== "OWNER") {
    return fail(403, "Only the renter or the owner can confirm the condition");
  }
  const late = !!rental.returnedAt && now >= conditionDueBy(rental.returnedAt);
  if (late && rental.status === "RETURN_PENDING" && !rental.depositOutcome) {
    await escalateSilentReturn(rental);
    return fail(409, "The 24 hours to confirm the condition have passed. An admin will review the return.");
  }
  if (!owesCondition(rental, actor, now)) {
    return fail(409, "There is no return waiting for your confirmation.");
  }

  const mine =
    actor === "RENTER"
      ? { renterCondition: verdict, renterConditionNote: note, renterConditionPhotoUrl: photoUrl }
      : { ownerCondition: verdict, ownerConditionNote: note, ownerConditionPhotoUrl: photoUrl };
  const unanswered = actor === "RENTER" ? { renterCondition: null } : { ownerCondition: null };

  const moved = await prisma.$transaction(async (tx) => {
    const { count } = await tx.rental.updateMany({
      where: { id: rental.id, status: rental.status, depositOutcome: null, ...unanswered },
      data: mine,
    });
    if (count === 0) return false;

    if (verdict === "PROBLEM" && rental.status === "RETURN_PENDING") {
      return openDispute(tx, {
        rental,
        kind: "RETURN_CONDITION",
        actor,
        actorId: user.id,
        notes: note ?? "Problem reported",
      });
    }
    await tx.rentalStatusLog.create({
      data: {
        rentalId: rental.id,
        oldStatus: rental.status,
        newStatus: rental.status,
        actorId: user.id,
        note:
          `${actor === "RENTER" ? "Renter" : "Owner"} confirmed the condition: ${verdict === "OK" ? "OK" : "problem"}` +
          (note ? `. ${note}` : ""),
      },
    });
    // The second OK decides the deposit. The row lock taken by the update
    // above makes a concurrent first OK visible here.
    const settled = await tx.rental.updateMany({
      where: {
        id: rental.id,
        status: "RETURN_PENDING",
        depositOutcome: null,
        renterCondition: "OK",
        ownerCondition: "OK",
      },
      data: { depositOutcome: "FULL_REFUND", depositToLender: 0 },
    });
    if (settled.count > 0) {
      await tx.rentalStatusLog.create({
        data: {
          rentalId: rental.id,
          oldStatus: "RETURN_PENDING",
          newStatus: "RETURN_PENDING",
          actorId: null,
          note: "Both sides confirmed the condition: the full deposit is refunded",
        },
      });
      await settleCompletion(tx, rental.id);
    }
    return true;
  });
  return finish(rentalId, moved);
}

/** The owner reports that an overdue item was never returned (H6). */
export async function reportMissingItem({
  rentalId,
  user,
  note,
}: {
  rentalId: string;
  user: User;
  note: string;
}): Promise<ActionResult> {
  const found = await loadAs(rentalId, user);
  if ("ok" in found) return found;
  const { rental, actor } = found;
  if (actor !== "OWNER") return fail(403, "Only the owner can report the item as not returned");
  if (rental.status !== "OVERDUE") {
    return fail(409, "An item can be reported missing once its rental is overdue.");
  }
  const moved = await prisma.$transaction((tx) =>
    openDispute(tx, { rental, kind: "MISSING_ITEM", actor, actorId: user.id, notes: note }),
  );
  return finish(rentalId, moved);
}
