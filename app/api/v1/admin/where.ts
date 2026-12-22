// The two rental filters that both a count in the admin queue and the list
// behind it use, so the number and the rows always agree.

import type { OwnerType, Prisma } from "@/lib/generated/prisma";
import { REQUEST_RESPONSE_MS, startOfUtcDay } from "@/lib/rentals/transitions";

/** Overdue (C2): marked, or past its end day before the daily job runs. */
export function overdueWhere(now = Date.now()) {
  return {
    OR: [
      { status: "OVERDUE" },
      { status: "ACTIVE", endDate: { lt: startOfUtcDay(now) } },
    ],
  } satisfies Prisma.RentalWhereInput;
}

/**
 * Requests that still wait for an answer: from the admins when the item is
 * the platform's (B4), else from its owner. One past its 24 hours (B2) is left
 * out: nobody can answer it any more, it only waits for the daily job.
 */
export function openRequestsWhere(ownerType: OwnerType, now = Date.now()) {
  return {
    status: "REQUESTED",
    item: { ownerType },
    createdAt: { gt: new Date(now - REQUEST_RESPONSE_MS) },
  } satisfies Prisma.RentalWhereInput;
}
