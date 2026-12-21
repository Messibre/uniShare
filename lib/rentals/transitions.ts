// The rental lifecycle: its states, who may move a rental between them, and
// the deadlines that bound a request and a hold. Shared by the server and the
// UI, so it imports no server code.

import type { RentalStatus as DbRentalStatus } from "@/lib/generated/prisma";

export const RENTAL_STATUSES = [
  "REQUESTED",
  "AWAITING_PAYMENT",
  "CONFIRMED",
  "ACTIVE",
  "RETURN_PENDING",
  "COMPLETED",
  "DECLINED",
  "EXPIRED",
  "WITHDRAWN",
  "CANCELLED",
  "OVERDUE",
  "DISPUTED",
] as const;

export type RentalStatus = (typeof RENTAL_STATUSES)[number];

// Fails to compile if this list and the Prisma enum drift apart.
const sameAsDb: [RentalStatus, DbRentalStatus] extends [DbRentalStatus, RentalStatus]
  ? true
  : never = true;
void sameAsDb;

/** Who acts on a rental. SYSTEM is the payment provider and the expiry job. */
export type Actor = "RENTER" | "OWNER" | "ADMIN" | "SYSTEM";

type Table = { [From in RentalStatus]: Partial<Record<RentalStatus, readonly Actor[]>> };

/**
 * Every allowed move, and who may make it. Anything not listed is refused.
 * Slice 3 implements request, approve, decline, withdraw, expire, cancel
 * before handover, payment, pickup and return. The rest (overdue, disputes,
 * completion) are here so later slices only add behaviour.
 */
export const TRANSITIONS: Table = {
  REQUESTED: {
    AWAITING_PAYMENT: ["OWNER"], // approve: hold the dates (B3)
    DECLINED: ["OWNER", "ADMIN"],
    WITHDRAWN: ["RENTER"],
    EXPIRED: ["SYSTEM"], // no answer within 24 hours (B2)
  },
  AWAITING_PAYMENT: {
    CONFIRMED: ["SYSTEM"], // payment verified
    WITHDRAWN: ["RENTER"],
    CANCELLED: ["OWNER", "ADMIN"],
    EXPIRED: ["SYSTEM"], // not paid within the hold
  },
  CONFIRMED: {
    ACTIVE: ["OWNER", "ADMIN"], // handover
    CANCELLED: ["RENTER", "OWNER", "ADMIN"], // before handover: full refund (C1)
    DISPUTED: ["RENTER", "OWNER"], // a second no-show (C4)
  },
  ACTIVE: {
    RETURN_PENDING: ["RENTER", "OWNER", "ADMIN"],
    OVERDUE: ["SYSTEM"],
    DISPUTED: ["RENTER", "OWNER"],
  },
  OVERDUE: {
    RETURN_PENDING: ["RENTER", "OWNER", "ADMIN"],
    DISPUTED: ["OWNER", "ADMIN"],
  },
  RETURN_PENDING: {
    COMPLETED: ["SYSTEM", "ADMIN"],
    DISPUTED: ["RENTER", "OWNER", "SYSTEM"],
  },
  DISPUTED: {
    ACTIVE: ["ADMIN"], // the handover happened after all
    RETURN_PENDING: ["ADMIN"], // the deposit is decided
    COMPLETED: ["ADMIN"],
    CANCELLED: ["ADMIN"],
  },
  COMPLETED: {},
  DECLINED: {},
  EXPIRED: {},
  WITHDRAWN: {},
  CANCELLED: {},
};

export function canTransition(from: RentalStatus, to: RentalStatus, actor: Actor) {
  return TRANSITIONS[from][to]?.includes(actor) ?? false;
}

/**
 * The moves a person can ask for from the rental page and dashboard, with the
 * button label. Other moves happen through the system or later slices.
 */
export const USER_ACTIONS = {
  AWAITING_PAYMENT: "Approve",
  ACTIVE: "Confirm handover",
  RETURN_PENDING: "Record return",
  DECLINED: "Decline",
  WITHDRAWN: "Withdraw request",
  CANCELLED: "Cancel",
} as const satisfies Partial<Record<RentalStatus, string>>;

export type UserAction = keyof typeof USER_ACTIONS;

export const USER_ACTION_TARGETS = Object.keys(USER_ACTIONS) as [UserAction, ...UserAction[]];

/** The user actions `actor` may take on a rental in `from`, in table order. */
export function actionsFor(from: RentalStatus, actor: Actor | null): UserAction[] {
  if (!actor) return [];
  return USER_ACTION_TARGETS.filter((to) => canTransition(from, to, actor));
}

type RentalParties = {
  renterId: string;
  ownerId: string;
  item?: { ownerType?: string | null } | null;
};

/**
 * The role `user` plays on `rental`. Admins act as the owner of platform
 * items (B4); the renter role wins, so an admin never approves their own
 * request.
 */
export function actorFor(
  rental: RentalParties,
  user: { id: string; role?: string | null } | null | undefined,
): Actor | null {
  if (!user) return null;
  const isAdmin = user.role === "ADMIN";
  if (user.id === rental.renterId) return "RENTER";
  if (user.id === rental.ownerId) return "OWNER";
  if (isAdmin && rental.item?.ownerType === "PLATFORM") return "OWNER";
  if (isAdmin) return "ADMIN";
  return null;
}

/** The owner has this long to answer a request (B2). */
export const REQUEST_RESPONSE_MS = 24 * 60 * 60 * 1000;
/** An approved request holds its dates this long for payment (B3). */
export const HOLD_MS = 10 * 60 * 60 * 1000;

type Clock = Date | number;
const ms = (t: Clock | string) => (typeof t === "number" ? t : new Date(t).getTime());

/** When an unanswered request expires. */
export function respondBy(createdAt: Date | string) {
  return new Date(ms(createdAt) + REQUEST_RESPONSE_MS);
}

/**
 * When a hold approved at `now` ends: ten hours later, or at the start date if
 * that comes first, since a booking cannot be paid after it starts.
 */
export function holdExpiry(now: Date, startDate: Date) {
  return new Date(Math.min(now.getTime() + HOLD_MS, startDate.getTime()));
}

type Deadlines = {
  status: RentalStatus;
  createdAt: Date | string;
  holdExpiresAt?: Date | string | null;
};

/**
 * True when the rental's deadline has passed but the expiry job has not run
 * yet. Such a rental is treated as EXPIRED: it blocks no dates and nobody can
 * act on it except to expire it.
 */
export function isPastDeadline(rental: Deadlines, now: Clock = Date.now()) {
  if (rental.status === "REQUESTED") return ms(respondBy(rental.createdAt)) <= ms(now);
  if (rental.status === "AWAITING_PAYMENT") {
    return !rental.holdExpiresAt || ms(rental.holdExpiresAt) <= ms(now);
  }
  return false;
}

/**
 * States in which a rental holds its dates, while the item has not come back
 * (returnedAt is null). rentals_no_overlap (migration 20261218130000) uses the
 * same list; keep them equal.
 */
export const BLOCKING_STATUSES = [
  "AWAITING_PAYMENT",
  "CONFIRMED",
  "ACTIVE",
  "OVERDUE",
  "RETURN_PENDING",
  "DISPUTED",
] as const satisfies readonly RentalStatus[];

/** States in which the item is promised or out, so the listing shows RENTED. */
export const ITEM_COMMITTED_STATUSES = [
  "CONFIRMED",
  "ACTIVE",
  "OVERDUE",
  "DISPUTED",
] as const satisfies readonly RentalStatus[];

/** Midnight UTC of the day `t` falls on. Rental dates are stored that way. */
export function startOfUtcDay(t: Date | string | number) {
  const day = new Date(t);
  day.setUTCHours(0, 0, 0, 0);
  return day;
}

/** True from the rental's first day: the handover and no-show reports wait for it. */
export function hasStarted(rental: { startDate: Date | string }, now: Clock = Date.now()) {
  return ms(now) >= startOfUtcDay(rental.startDate).getTime();
}

/** The renter may object to a handover for this long after it (H1). */
export const HANDOVER_OBJECTION_MS = 24 * 60 * 60 * 1000;

type Handover = {
  status: RentalStatus;
  handoverAt?: Date | string | null;
  disputes?: readonly { kind: string }[];
};

/**
 * True while the renter may object to the handover (H1): within 24 hours of
 * it, and only once. After an admin decides an objection the handover stands.
 */
export function canObjectToHandover(rental: Handover, now: Clock = Date.now()) {
  return (
    rental.status === "ACTIVE" &&
    !!rental.handoverAt &&
    ms(now) < ms(rental.handoverAt) + HANDOVER_OBJECTION_MS &&
    !rental.disputes?.some((d) => d.kind === "HANDOVER")
  );
}

/** Both sides confirm the returned item's condition within this long (H5). */
export const CONDITION_WINDOW_MS = 24 * 60 * 60 * 1000;

export function conditionDueBy(returnedAt: Date | string) {
  return new Date(ms(returnedAt) + CONDITION_WINDOW_MS);
}

type AfterReturn = {
  status: RentalStatus;
  returnedAt?: Date | string | null;
  depositOutcome?: string | null;
  renterCondition?: string | null;
  ownerCondition?: string | null;
};

/**
 * True while `actor` still owes a verdict on the returned item: within 24
 * hours of the return, before the deposit outcome is decided. A side may
 * still answer once the other side's problem report opened a dispute, as
 * evidence for the admin.
 */
export function owesCondition(rental: AfterReturn, actor: Actor | null, now: Clock = Date.now()) {
  if (actor !== "RENTER" && actor !== "OWNER") return false;
  const answered = actor === "RENTER" ? rental.renterCondition : rental.ownerCondition;
  return (
    (rental.status === "RETURN_PENDING" || rental.status === "DISPUTED") &&
    !!rental.returnedAt &&
    !rental.depositOutcome &&
    !answered &&
    ms(now) < ms(conditionDueBy(rental.returnedAt))
  );
}

/**
 * True when the rental only waits to be completed: the item is back and the
 * deposit outcome is decided, by both sides saying OK or by an admin.
 * Completion (commission, refunds, payouts) reads depositOutcome and
 * depositToLender.
 */
export function isReadyForCompletion(rental: Pick<AfterReturn, "status" | "depositOutcome">) {
  return rental.status === "RETURN_PENDING" && !!rental.depositOutcome;
}

/** Each side sees the other's phone number only once the booking is paid (H3). */
export function sharesPhoneNumbers(status: RentalStatus) {
  return (PAID_STATUSES as readonly RentalStatus[]).includes(status);
}

/** States that mean the renter paid and the money was not refunded. */
export const PAID_STATUSES = [
  "CONFIRMED",
  "ACTIVE",
  "OVERDUE",
  "RETURN_PENDING",
  "COMPLETED",
  "DISPUTED",
] as const satisfies readonly RentalStatus[];
