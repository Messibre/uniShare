import type { Prisma } from "@/lib/generated/prisma";
import { notifyTransition } from "@/lib/notifications";
import {
  canTransition,
  ITEM_COMMITTED_STATUSES,
  type Actor,
  type RentalStatus,
} from "./transitions";

/** Thrown when the transition table does not allow a move. */
export class TransitionRefused extends Error {
  constructor(
    readonly from: RentalStatus,
    readonly to: RentalStatus,
    readonly actor: Actor,
  ) {
    super(`A ${actor.toLowerCase()} cannot move a rental from ${from} to ${to}`);
    this.name = "TransitionRefused";
  }
}

export type TransitionInput = {
  rental: { id: string; status: RentalStatus; itemId: string };
  to: RentalStatus;
  actor: Actor;
  /** The user making the change; omit for SYSTEM. */
  actorId?: string | null;
  note?: string;
  /** Columns that change with this move. */
  data?: Omit<Prisma.RentalUpdateManyMutationInput, "status">;
};

const committed = (s: RentalStatus) =>
  (ITEM_COMMITTED_STATUSES as readonly RentalStatus[]).includes(s);

/**
 * The only way a rental's status changes. Checks the transition table, writes
 * the new status only if nobody changed it since `rental` was read, logs the
 * change, tells the people it concerns, and keeps the listing's RENTED flag in
 * step.
 *
 * Returns false when another request moved the rental first; throws
 * TransitionRefused when the table forbids the move.
 */
export async function transitionRental(
  tx: Prisma.TransactionClient,
  { rental, to, actor, actorId = null, note, data = {} }: TransitionInput,
): Promise<boolean> {
  const from = rental.status;
  if (!canTransition(from, to, actor)) throw new TransitionRefused(from, to, actor);

  const { count } = await tx.rental.updateMany({
    where: { id: rental.id, status: from },
    data: { status: to, ...data },
  });
  if (count === 0) return false;

  await tx.rentalStatusLog.create({
    data: {
      rentalId: rental.id,
      oldStatus: from,
      newStatus: to,
      note: note ?? `Status changed from ${from} to ${to}`,
      actorId,
    },
  });
  await notifyTransition(tx, { rentalId: rental.id, to, actorId });

  // Item status is the listing's flag, written as before: RENTED while a
  // booking is paid or out, AVAILABLE once none is. MAINTENANCE and REMOVED
  // are never overwritten.
  if (!committed(from) && committed(to)) {
    await tx.item.updateMany({
      where: { id: rental.itemId, status: "AVAILABLE" },
      data: { status: "RENTED" },
    });
  } else if (committed(from) && !committed(to)) {
    const others = await tx.rental.count({
      where: {
        itemId: rental.itemId,
        id: { not: rental.id },
        status: { in: [...ITEM_COMMITTED_STATUSES] },
        returnedAt: null,
        deletedAt: null,
      },
    });
    if (others === 0) {
      await tx.item.updateMany({
        where: { id: rental.itemId, status: "RENTED" },
        data: { status: "AVAILABLE" },
      });
    }
  }
  return true;
}

/**
 * True for the error Postgres raises when rentals_no_overlap refuses a hold.
 * Prisma passes the driver's message through, which names the constraint.
 */
export function isOverlapViolation(error: unknown) {
  const err = error as { message?: unknown; meta?: unknown } | null;
  const text = `${String(err?.message ?? "")} ${JSON.stringify(err?.meta ?? {})}`;
  return text.includes("rentals_no_overlap");
}

/**
 * Locks the item's row until the transaction ends. Approvals and admin date
 * blocks take it, so a block and a hold for the same item never pass their
 * overlap checks at the same time.
 */
export async function lockItem(tx: Prisma.TransactionClient, itemId: string) {
  await tx.$queryRaw`SELECT id FROM "uniShare"."items" WHERE id = ${itemId} FOR UPDATE`;
}
