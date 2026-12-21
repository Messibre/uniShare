import type { DisputeKind, Prisma } from "@/lib/generated/prisma";
import type { Actor } from "./transitions";
import { transitionRental, type TransitionInput } from "./write";

/**
 * Moves the rental to DISPUTED and opens the dispute an admin will decide, in
 * the caller's transaction. The move only happens from the state the rental
 * was read in, so a rental never gets two open disputes. Returns false when
 * another request moved it first.
 */
export async function openDispute(
  tx: Prisma.TransactionClient,
  {
    rental,
    kind,
    actor,
    actorId = null,
    notes,
    data,
  }: {
    rental: TransitionInput["rental"];
    kind: DisputeKind;
    actor: Actor;
    /** The user who opened it; null when the system did. */
    actorId?: string | null;
    notes: string;
    data?: TransitionInput["data"];
  },
) {
  const moved = await transitionRental(tx, {
    rental,
    to: "DISPUTED",
    actor,
    actorId,
    note: `${DISPUTE_TITLES[kind]}: ${notes}`,
    data,
  });
  if (!moved) return false;
  await tx.dispute.create({ data: { rentalId: rental.id, kind, openedById: actorId, notes } });
  return true;
}

export const DISPUTE_TITLES: Record<DisputeKind, string> = {
  HANDOVER: "Handover objection",
  NO_SHOW: "Second no-show",
  RETURN_CONDITION: "Return condition",
  MISSING_ITEM: "Item not returned",
};
