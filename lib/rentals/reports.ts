// What either side reports about a paid rental beyond a plain status move:
// an objection to the handover, a no-show, the returned item's condition, an
// item that never came back. Each may open a dispute for an admin.

import prisma from "@/lib/prisma";
import { fail, finish, readRental, type ActionResult, type Failure, type Rental, type User } from "./actions";
import { openDispute } from "./disputes";
import { actorFor, canObjectToHandover, type Actor } from "./transitions";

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
