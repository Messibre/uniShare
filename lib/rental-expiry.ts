import prisma from "@/lib/prisma";

// A request must be paid within this time. Until then it holds its dates,
// so an unpaid request cannot block an item for long.
export const UNPAID_RENTAL_TTL_MS = 30 * 60 * 1000;

const BATCH_SIZE = 500;

/**
 * Cancels PENDING rentals older than the TTL that have no successful payment
 * and no checkout started within the TTL. Safe to run any number of times.
 */
export async function expireUnpaidRentals({
  itemId,
  now = new Date(),
}: { itemId?: string; now?: Date } = {}) {
  const cutoff = new Date(now.getTime() - UNPAID_RENTAL_TTL_MS);
  const stale = await prisma.rental.findMany({
    where: {
      ...(itemId ? { itemId } : {}),
      status: "PENDING",
      deletedAt: null,
      createdAt: { lt: cutoff },
      payments: {
        none: {
          OR: [
            { status: "SUCCESS" },
            { status: "PENDING", createdAt: { gte: cutoff } },
          ],
        },
      },
    },
    select: { id: true },
    take: BATCH_SIZE,
  });

  let expired = 0;
  for (const { id } of stale) {
    const cancelled = await prisma.$transaction(async (tx) => {
      // Skip it if a payment confirmed it or someone cancelled it meanwhile.
      const { count } = await tx.rental.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
      if (count === 0) return false;
      await tx.rentalStatusLog.create({
        data: {
          rentalId: id,
          oldStatus: "PENDING",
          newStatus: "CANCELLED",
          note: "Expired: not paid within 30 minutes",
        },
      });
      return true;
    });
    if (cancelled) expired += 1;
  }
  return expired;
}
