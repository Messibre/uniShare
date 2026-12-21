// Deadlines the cron job enforces after payment: returns nobody confirmed in
// time. Each run is safe to repeat: a rental moves only from the state it
// was read in.

import prisma from "@/lib/prisma";
import { openDispute } from "./disputes";
import { CONDITION_WINDOW_MS, type RentalStatus } from "./transitions";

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
