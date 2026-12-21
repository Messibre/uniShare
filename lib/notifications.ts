// In-app notifications for rental events. Email stays for payment events
// only (N1). Every notice is written through notify, inside the caller's
// transaction, so it exists exactly when the change it reports does.

import prisma from "@/lib/prisma";
import type { NotificationType, Prisma } from "@/lib/generated/prisma";
import type { RentalStatus } from "@/lib/rentals/transitions";

type Tx = Prisma.TransactionClient;

export type NotificationInput = {
  userId: string;
  type: NotificationType;
  rentalId?: string | null;
  /** Names the event and the recipient. A key already stored inserts nothing. */
  dedupeKey: string;
};

/**
 * Stores notifications, skipping any whose dedupe key exists. Duplicates are
 * skipped rather than raised, so a repeat never aborts the caller's
 * transaction. Returns how many were stored.
 */
export async function notify(tx: Tx, input: NotificationInput | NotificationInput[]) {
  const data = Array.isArray(input) ? input : [input];
  if (data.length === 0) return 0;
  const { count } = await tx.notification.createMany({ data, skipDuplicates: true });
  return count;
}

export type Audience = "RENTER" | "OWNER" | "ADMINS";

type Rule = { type: NotificationType; to: readonly Audience[]; platformAdmins?: true };

/**
 * Who hears about a rental entering each state. A state not listed notifies
 * no one. Admins answer requests for platform items (B4), so they hear about
 * those requests as well as every dispute.
 */
const ON_ENTER: Partial<Record<RentalStatus, Rule>> = {
  REQUESTED: { type: "REQUEST_RECEIVED", to: ["OWNER"], platformAdmins: true },
  AWAITING_PAYMENT: { type: "REQUEST_APPROVED", to: ["RENTER"] },
  DECLINED: { type: "REQUEST_DECLINED", to: ["RENTER"] },
  EXPIRED: { type: "REQUEST_EXPIRED", to: ["RENTER"] },
  CONFIRMED: { type: "BOOKING_CONFIRMED", to: ["RENTER", "OWNER"] },
  ACTIVE: { type: "HANDED_OVER", to: ["RENTER", "OWNER"] },
  RETURN_PENDING: { type: "RETURN_STARTED", to: ["RENTER", "OWNER"] },
  DISPUTED: { type: "DISPUTE_OPENED", to: ["RENTER", "OWNER", "ADMINS"] },
  COMPLETED: { type: "RENTAL_COMPLETED", to: ["RENTER", "OWNER"] },
  CANCELLED: { type: "RENTAL_CANCELLED", to: ["RENTER", "OWNER"] },
};

/** Which audiences get which notification when `rental` enters `to`. */
export function notificationsForTransition(
  rental: { item: { ownerType: string } },
  to: RentalStatus,
): { to: Audience; type: NotificationType }[] {
  const rule = ON_ENTER[to];
  if (!rule) return [];
  const audiences: Audience[] = [...rule.to];
  if (rule.platformAdmins && rental.item.ownerType === "PLATFORM") audiences.push("ADMINS");
  return audiences.map((audience) => ({ to: audience, type: rule.type }));
}

/**
 * Notifies everyone who should hear that a rental entered `to`, except the
 * person who moved it. Call it in the transaction that made the change, after
 * the status log line is written: the key counts the rental's entries into
 * `to`, so calling it twice for one change stores nothing new, and entering
 * the same state again later notifies again.
 */
export async function notifyTransition(
  tx: Tx,
  { rentalId, to, actorId = null }: { rentalId: string; to: RentalStatus; actorId?: string | null },
) {
  if (!ON_ENTER[to]) return 0;
  const rental = await tx.rental.findUnique({
    where: { id: rentalId },
    select: { id: true, renterId: true, ownerId: true, item: { select: { ownerType: true } } },
  });
  if (!rental) return 0;

  const planned = notificationsForTransition(rental, to);
  const recipients = new Map<string, NotificationType>();
  for (const { to: audience, type } of planned) {
    for (const userId of await resolve(tx, rental, audience)) recipients.set(userId, type);
  }
  if (actorId) recipients.delete(actorId);
  if (recipients.size === 0) return 0;

  const entry = await tx.rentalStatusLog.count({ where: { rentalId, newStatus: to } });
  return notify(
    tx,
    [...recipients].map(([userId, type]) => ({
      userId,
      type,
      rentalId,
      dedupeKey: `${rentalId}:${to}:${entry}:${userId}`,
    })),
  );
}

async function resolve(
  tx: Tx,
  rental: { renterId: string; ownerId: string },
  audience: Audience,
): Promise<string[]> {
  if (audience === "RENTER") return [rental.renterId];
  if (audience === "OWNER") return [rental.ownerId];
  // The demo admin is shared with visitors and acts on nothing.
  const admins = await tx.endUser.findMany({
    where: { role: "ADMIN", deletedAt: null, isDemoAdmin: false },
    select: { id: true },
  });
  return admins.map((a) => a.id);
}

/** Renters hear this long before their hold ends. */
export const HOLD_REMINDER_MS = 2 * 60 * 60 * 1000;
const HOLD_BATCH = 500;

/**
 * Reminds renters whose unpaid hold ends within two hours. Safe to run as
 * often as the cron likes: each hold is reminded once. Returns how many
 * reminders were stored.
 */
export async function notifyExpiringHolds({ now = new Date() }: { now?: Date } = {}) {
  const holds = await prisma.rental.findMany({
    where: {
      status: "AWAITING_PAYMENT",
      deletedAt: null,
      holdExpiresAt: { gt: now, lte: new Date(now.getTime() + HOLD_REMINDER_MS) },
      payments: { none: { status: "SUCCESS" } },
    },
    select: { id: true, renterId: true },
    orderBy: { holdExpiresAt: "asc" },
    take: HOLD_BATCH,
  });
  return notify(
    prisma,
    holds.map((hold) => ({
      userId: hold.renterId,
      type: "HOLD_EXPIRING" as const,
      rentalId: hold.id,
      dedupeKey: `${hold.id}:HOLD_EXPIRING:${hold.renterId}`,
    })),
  );
}
