// Deadlines the cron job enforces after payment: items not back by the end
// date, returns nobody confirmed in time. Each run is safe to repeat: a
// rental moves only from the state it was read in.

import prisma from "@/lib/prisma";
import { openDispute } from "./disputes";
import { CONDITION_WINDOW_MS, startOfUtcDay, type RentalStatus } from "./transitions";
import { transitionRental } from "./write";

const BATCH_SIZE = 500;

type Return = {
  id: string;
  status: RentalStatus;
  itemId: string;
  renterCondition: string | null;
  ownerCondition: string | null;
};

function silenceNote({ renterCondition, ownerCondition }: Return) {
  const silent = !renterCondition && !ownerCondition
    ? "either side"
    : !renterCondition
      ? "the renter"
      : "the owner";
  return `No condition confirmation from ${silent} within 24 hours of the return`;
}

/** Sends one return with a silent side to an admin (H5). Silence is never consent. */
export function escalateSilentReturn(rental: Return) {
  return prisma.$transaction((tx) =>
    openDispute(tx, { rental, kind: "RETURN_CONDITION", actor: "SYSTEM", notes: silenceNote(rental) }),
  );
}

/** Every return still waiting on a side 24 hours on. Returns how many moved. */
export async function escalateSilentReturns({ now = new Date() }: { now?: Date } = {}) {
  const due = await prisma.rental.findMany({
    where: {
      status: "RETURN_PENDING",
      deletedAt: null,
      depositOutcome: null,
      returnedAt: { lte: new Date(now.getTime() - CONDITION_WINDOW_MS) },
      OR: [{ renterCondition: null }, { ownerCondition: null }],
    },
    select: { id: true, status: true, itemId: true, renterCondition: true, ownerCondition: true },
    orderBy: { returnedAt: "asc" },
    take: BATCH_SIZE,
  });
  let moved = 0;
  for (const rental of due) {
    if (await escalateSilentReturn(rental)) moved += 1;
  }
  return moved;
}

/**
 * Active rentals whose end day is over (UTC, like the pickup rule) are
 * OVERDUE (C2). No fee: admins see them in the attention queue, and the
 * owner can report the item missing.
 */
export async function markOverdueRentals({ now = new Date() }: { now?: Date } = {}) {
  const due = await prisma.rental.findMany({
    where: { status: "ACTIVE", deletedAt: null, endDate: { lt: startOfUtcDay(now) } },
    select: { id: true, status: true, itemId: true },
    orderBy: { endDate: "asc" },
    take: BATCH_SIZE,
  });
  let moved = 0;
  for (const rental of due) {
    const ok = await prisma.$transaction((tx) =>
      transitionRental(tx, {
        rental,
        to: "OVERDUE",
        actor: "SYSTEM",
        note: "Overdue: not returned by the end date",
      }),
    );
    if (ok) moved += 1;
  }
  return moved;
}
