import type { Prisma } from "@/lib/generated/prisma";
import { BLOCKING_STATUSES } from "./transitions";

type Client = Pick<Prisma.TransactionClient, "rental" | "availabilityBlock">;

/**
 * Rentals that hold their dates at `now`. A hold whose time is up blocks
 * nothing, whether or not the expiry job has reached it.
 */
export function blockingRentalWhere(now: Date): Prisma.RentalWhereInput {
  return {
    deletedAt: null,
    returnedAt: null,
    status: { in: [...BLOCKING_STATUSES] },
    NOT: { status: "AWAITING_PAYMENT", holdExpiresAt: { lte: now } },
  };
}

export type Conflict = "booked" | "blocked";

/**
 * Why [start, end) is not free for the item at `now`, or null when it is.
 * Ranges are half-open: a rental may start the day another ends.
 */
export async function findConflict(
  db: Client,
  {
    itemId,
    start,
    end,
    now,
    ignoreRentalId,
  }: { itemId: string; start: Date; end: Date; now: Date; ignoreRentalId?: string },
): Promise<Conflict | null> {
  const overlaps = { startDate: { lt: end }, endDate: { gt: start } };
  const [rental, block] = await Promise.all([
    db.rental.findFirst({
      where: {
        AND: [blockingRentalWhere(now), { itemId, ...overlaps }],
        ...(ignoreRentalId ? { id: { not: ignoreRentalId } } : {}),
      },
      select: { id: true },
    }),
    db.availabilityBlock.findFirst({ where: { itemId, ...overlaps }, select: { id: true } }),
  ]);
  if (rental) return "booked";
  if (block) return "blocked";
  return null;
}

export const CONFLICT_MESSAGES: Record<Conflict, string> = {
  booked: "Item is already booked for these dates",
  blocked: "Item is not available on these dates",
};
