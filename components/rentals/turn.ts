// Whose turn it is on a rental, and what they do next, in the words of the
// person looking at it. One table: a row for every stage a rental can be in, a
// column for every kind of viewer. Pages read it; none of them decides again.

import type { Rental } from "@/lib/hooks/useRentals";
import { campusName } from "@/lib/campuses";
import { addMoney, formatMoney } from "@/lib/money";
import {
  actorFor,
  conditionDueBy,
  hasStarted,
  isPastDeadline,
  owesCondition,
  respondBy,
  type Actor,
  type RentalStatus,
  type UserAction,
} from "@/lib/rentals/transitions";
import { formatDay } from "@/lib/utils/format";
import { shortNames } from "./names";
import { paymentView, priceOf } from "./payment-view";

/**
 * Who is looking. PLATFORM is an admin acting as the owner of one of
 * UniShare's own items (B4); ADMIN only watches a rental between two people.
 */
export type Viewer = "RENTER" | "OWNER" | "PLATFORM" | "ADMIN";

/**
 * The rental's status, split where people need different words: a paid booking
 * before and from its first day, a return inside and after its 24 hours, and a
 * request that expired unanswered or unpaid.
 */
export const STAGES = [
  "REQUESTED",
  "HELD",
  "BOOKED",
  "MEETING",
  "ON_RENT",
  "OVERDUE",
  "CHECKING",
  "SILENT",
  "SETTLING",
  "DISPUTED",
  "COMPLETED",
  "DECLINED",
  "UNANSWERED",
  "UNPAID",
  "WITHDRAWN",
  "CANCELLED",
] as const;
export type Stage = (typeof STAGES)[number];

/** The one next step, for whoever looks. */
export type Step =
  | { kind: "pay" }
  | { kind: "condition" }
  | { kind: "move"; to: UserAction }
  | { kind: "link"; href: string; label: string };

/** `day` deadlines run to the end of that day; `time` ones to the minute. */
export type Due = {
  label: string;
  at: Date;
  unit: "time" | "day";
  /** The item is still out after this day. */
  late?: true;
};

type Whose = "you" | "renter" | "owner" | "both" | "admin" | null;

type Cell = {
  whose: Whose;
  headline: string;
  text: string;
  due?: Due;
  step?: Step;
};

export type Turn = Cell & {
  stage: Stage;
  viewer: Viewer;
  /** The rental's status, with a deadline that passed counted as expired. */
  status: RentalStatus;
  /** "Your turn", "Abel's turn", or null when nobody has to act. */
  turn: string | null;
};

type Facts = {
  renter: string;
  owner: string;
  /** " at AAU Arat Kilo", or nothing when the listing names no campus. */
  at: string;
  start: string;
  end: string;
  total: string;
  /** "the full 500 ETB deposit", "the deposit", or null when there is none. */
  deposit: string | null;
  /** What the renter gets back, once that is certain. */
  refund: string | null;
  refundSent: boolean;
  /** The part of the deposit an admin gave to the owner. */
  kept: string | null;
  owes: boolean;
  otherAnswered: boolean;
  payFailed: boolean;
  dispute: NonNullable<Rental["disputes"]>[number]["kind"] | null;
  cancelledBy: "renter" | "owner" | "admin";
  respondBy: Date;
  payBy: Date;
  startAt: Date;
  endAt: Date;
  answerBy: Date;
  itemHref: string;
  /** Calls the other person, once their number is shared (H3). */
  call?: Step;
};

export function stageOf(rental: Rental, now: number = Date.now()): Stage {
  const lapsed = isPastDeadline(rental, now);
  switch (rental.status) {
    case "REQUESTED":
      return lapsed ? "UNANSWERED" : "REQUESTED";
    case "AWAITING_PAYMENT":
      return lapsed ? "UNPAID" : "HELD";
    case "EXPIRED":
      // Only an approved request ever had a hold.
      return rental.holdExpiresAt ? "UNPAID" : "UNANSWERED";
    case "CONFIRMED":
      return hasStarted(rental, now) ? "MEETING" : "BOOKED";
    case "ACTIVE":
      return "ON_RENT";
    case "RETURN_PENDING":
      if (rental.depositOutcome) return "SETTLING";
      return rental.returnedAt && now >= conditionDueBy(rental.returnedAt).getTime()
        ? "SILENT"
        : "CHECKING";
    default:
      return rental.status;
  }
}

export function viewerOf(rental: Rental, actor: Actor | null): Viewer {
  if (actor === "RENTER") return "RENTER";
  if (actor === "OWNER") return rental.item?.ownerType === "PLATFORM" ? "PLATFORM" : "OWNER";
  return "ADMIN";
}

function factsOf(rental: Rental, viewer: Viewer, now: number): Facts {
  const campus = campusName(rental.item?.campusId);
  const { deposit } = priceOf(rental);
  const side = viewer === "RENTER" ? "RENTER" : viewer === "ADMIN" ? null : "OWNER";
  const cancelled = rental.statusLogs?.findLast((l) => l.newStatus === "CANCELLED");
  const refund = refundOf(rental);
  const names = shortNames(rental);
  const other = viewer === "RENTER" ? rental.owner : rental.renter;
  return {
    renter: names.renter ?? "The renter",
    owner: names.owner ?? "The owner",
    at: campus ? ` at ${campus}` : "",
    start: formatDay(rental.startDate),
    end: formatDay(rental.endDate),
    total: formatMoney(rental.totalPrice),
    deposit:
      deposit === null ? "the deposit" : deposit > 0 ? `the ${formatMoney(deposit)} deposit` : null,
    refund: refund && formatMoney(refund.amount),
    refundSent: refund?.sent ?? false,
    kept: rental.depositToLender ? formatMoney(rental.depositToLender) : null,
    owes: owesCondition(rental, side, now),
    otherAnswered: !!(viewer === "RENTER" ? rental.ownerCondition : rental.renterCondition),
    payFailed: paymentView(rental).state === "failed",
    dispute: rental.disputes?.find((d) => d.status === "OPEN")?.kind ?? null,
    cancelledBy:
      cancelled?.actorId === rental.renterId
        ? "renter"
        : cancelled?.actorId === rental.ownerId
          ? "owner"
          : "admin",
    respondBy: respondBy(rental.createdAt),
    payBy: new Date(rental.holdExpiresAt ?? 0),
    startAt: new Date(rental.startDate),
    endAt: new Date(rental.endDate),
    answerBy: conditionDueBy(rental.returnedAt ?? rental.updatedAt),
    itemHref: `/items/${rental.itemId}`,
    call:
      viewer !== "ADMIN" && other?.phone
        ? {
            kind: "link",
            href: `tel:${other.phone.replace(/\s/g, "")}`,
            label: `Call ${(viewer === "RENTER" ? names.owner : names.renter) ?? other.fullName}`,
          }
        : undefined,
  };
}

/**
 * What goes back to the renter: the recorded refund, or what is certain to be
 * owed when the list has not recorded one. A paid rental that is cancelled is
 * always owed back in full (C1), and so is money that came too late.
 */
export function refundOf(rental: Rental): { amount: number; sent: boolean } | null {
  const paid = rental.payments?.find((p) => p.status === "SUCCESS");
  // On a paid rental, a stray payment's refund says nothing about the rental.
  const recorded = (rental.refunds ?? []).filter((r) => !paid || !isStray(r));
  const unsent = recorded.filter((r) => r.status === "OWED");
  const shown = unsent.length > 0 ? unsent : recorded;
  if (shown.length > 0) {
    return { amount: addMoney(...shown.map((r) => r.amount)), sent: unsent.length === 0 };
  }
  if (paid) return rental.status === "CANCELLED" ? { amount: paid.amount, sent: false } : null;
  const owed = rental.payments?.find((p) => p.status === "NEEDS_REFUND");
  return owed ? { amount: owed.amount, sent: false } : null;
}

/** A refund of a payment that never booked anything: too late, or the wrong amount. */
export const isStray = (refund: { reason: string }) =>
  refund.reason === "LATE_PAYMENT" || refund.reason === "AMOUNT_MISMATCH";

const move = (to: UserAction): Step => ({ kind: "move", to });
const DECIDE: Step = { kind: "link", href: "/admin/disputes", label: "Open the review" };
const seeItem = (f: Facts, label = "See the listing"): Step => ({
  kind: "link",
  href: f.itemHref,
  label,
});

/** "1,350 ETB goes back to you." or "… was sent back to you.", when money is owed. */
const refundLine = (f: Facts, to: string) =>
  f.refund
    ? f.refundSent
      ? `${f.refund} was sent back to ${to}.`
      : `${f.refund} goes back to ${to}. Our team sends it by hand.`
    : `Nothing was paid, so there is nothing to refund.`;

const whoCancelled = (f: Facts, you: "renter" | "owner" | null) =>
  f.cancelledBy === you
    ? "You cancelled this rental"
    : `${{ renter: f.renter, owner: f.owner, admin: "An admin" }[f.cancelledBy]} cancelled this rental`;

/** What the open review is about, in plain words. */
const REVIEW = {
  HANDOVER: "The renter said something was wrong at the handover.",
  NO_SHOW: "Someone did not come to the handover, for the second time.",
  RETURN_CONDITION: "The two sides did not both say the item came back fine.",
  MISSING_ITEM: "The owner said the item never came back.",
} as const;
const reviewText = (f: Facts, you?: "renter" | "owner") => {
  if (you === "renter" && f.dispute === "HANDOVER") return "You said something was wrong at the handover.";
  if (you === "owner" && f.dispute === "MISSING_ITEM") return "You said the item never came back.";
  return f.dispute ? REVIEW[f.dispute] : "Something needs a decision.";
};

type Row = Record<Viewer, (f: Facts) => Cell>;

const TURNS: Record<Stage, Row> = {
  REQUESTED: {
    RENTER: (f) => ({
      whose: "owner",
      headline: `Waiting for ${f.owner} to answer`,
      text: "You pay nothing until they say yes. If they don't answer in time, the request ends.",
      due: { label: "Answer due by", at: f.respondBy, unit: "time" },
    }),
    OWNER: (f) => ({
      whose: "you",
      headline: `${f.renter} wants to rent this`,
      text: `A yes holds the days for up to 10 hours, so ${f.renter} can pay. No answer ends the request.`,
      due: { label: "Answer by", at: f.respondBy, unit: "time" },
      step: move("AWAITING_PAYMENT"),
    }),
    PLATFORM: (f) => ({
      whose: "you",
      headline: `${f.renter} wants to rent a UniShare item`,
      text: "Any admin can answer. A yes holds the days for up to 10 hours. No answer ends the request.",
      due: { label: "Answer by", at: f.respondBy, unit: "time" },
      step: move("AWAITING_PAYMENT"),
    }),
    ADMIN: (f) => ({
      whose: "owner",
      headline: `${f.renter} is waiting for ${f.owner}`,
      text: "Only the owner can approve. You can decline it for them.",
      due: { label: "Answer due by", at: f.respondBy, unit: "time" },
    }),
  },

  HELD: {
    RENTER: (f) => ({
      whose: "you",
      headline: f.payFailed ? "Your payment didn't go through" : "Pay to book these days",
      text: f.payFailed
        ? "Nothing was booked. Try again before the time runs out, or the days are released."
        : f.refund
          ? `Your last payment did not match the price, so nothing is booked. ${refundLine(f, "you")} Pay again to book these days.`
          : `${f.owner} said yes. The days are held for you while you pay.`,
      due: { label: "Pay by", at: f.payBy, unit: "time" },
      step: { kind: "pay" },
    }),
    OWNER: (f) => ({
      whose: "renter",
      headline: `Waiting for ${f.renter} to pay`,
      text: "You said yes, so the days are held. If the time runs out, they are free again.",
      due: { label: "Payment due by", at: f.payBy, unit: "time" },
    }),
    PLATFORM: (f) => ({
      whose: "renter",
      headline: `Waiting for ${f.renter}'s payment`,
      text: "The request is approved and the days are held. Unpaid, they are free again.",
      due: { label: "Payment due by", at: f.payBy, unit: "time" },
    }),
    ADMIN: (f) => ({
      whose: "renter",
      headline: `${f.renter} has to pay now`,
      text: `${f.owner} said yes. If the time runs out, the days are free again.`,
      due: { label: "Payment due by", at: f.payBy, unit: "time" },
    }),
  },

  BOOKED: {
    RENTER: (f) => ({
      whose: null,
      headline: "Paid. The days are yours",
      text: `Meet ${f.owner} on ${f.start}${f.at}. Agree on a time first.`,
      due: { label: "You collect it on", at: f.startAt, unit: "day" },
      step: f.call,
    }),
    OWNER: (f) => ({
      whose: null,
      headline: `${f.renter} paid. The days are booked`,
      text: `Bring the item on ${f.start}${f.at}. You confirm the handover here on that day.`,
      due: { label: "You hand it over on", at: f.startAt, unit: "day" },
      step: f.call,
    }),
    PLATFORM: (f) => ({
      whose: null,
      headline: `${f.renter} paid for this UniShare item`,
      text: `Hand it over on ${f.start}${f.at}. Any admin can confirm the handover from that day.`,
      due: { label: "Hand it over on", at: f.startAt, unit: "day" },
      step: f.call,
    }),
    ADMIN: (f) => ({
      whose: null,
      headline: "Paid and booked",
      text: `${f.owner} hands the item to ${f.renter} on ${f.start}. Nothing to do before then.`,
      due: { label: "Handover on", at: f.startAt, unit: "day" },
    }),
  },

  MEETING: {
    RENTER: (f) => ({
      whose: "owner",
      headline: `Meet ${f.owner} and collect it`,
      text: `Check the item before you take it. ${f.owner} then confirms the handover here.`,
      due: { label: "First day", at: f.startAt, unit: "day" },
      step: f.call,
    }),
    OWNER: (f) => ({
      whose: "you",
      headline: `Hand the item to ${f.renter}`,
      text: `Confirm the handover once ${f.renter} has the item, not before.`,
      due: { label: "First day", at: f.startAt, unit: "day" },
      step: move("ACTIVE"),
    }),
    PLATFORM: (f) => ({
      whose: "you",
      headline: `Hand UniShare's item to ${f.renter}`,
      text: "Confirm the handover once the renter has the item, not before.",
      due: { label: "First day", at: f.startAt, unit: "day" },
      step: move("ACTIVE"),
    }),
    ADMIN: (f) => ({
      whose: "owner",
      headline: `${f.owner} hands the item over`,
      text: `${f.owner} confirms the handover. You can do it for them if they ask.`,
      due: { label: "First day", at: f.startAt, unit: "day" },
    }),
  },

  ON_RENT: {
    RENTER: (f) => ({
      whose: "you",
      headline: `Bring it back by ${f.end}`,
      text: `Meet ${f.owner}${f.at}. Record the return here when ${f.owner} has the item again.`,
      due: { label: "Return day", at: f.endAt, unit: "day" },
      step: move("RETURN_PENDING"),
    }),
    OWNER: (f) => ({
      whose: "renter",
      headline: `${f.renter} has your item`,
      text: `It is due back on ${f.end}. Record the return when you have it in your hands.`,
      due: { label: "Return day", at: f.endAt, unit: "day" },
      step: move("RETURN_PENDING"),
    }),
    PLATFORM: (f) => ({
      whose: "renter",
      headline: `${f.renter} has UniShare's item`,
      text: `It is due back on ${f.end}. Record the return when an admin has it.`,
      due: { label: "Return day", at: f.endAt, unit: "day" },
      step: move("RETURN_PENDING"),
    }),
    ADMIN: (f) => ({
      whose: "renter",
      headline: `${f.renter} has the item`,
      text: `It goes back to ${f.owner} on ${f.end}. Either side records the return.`,
      due: { label: "Return day", at: f.endAt, unit: "day" },
    }),
  },

  OVERDUE: {
    RENTER: (f) => ({
      whose: "you",
      headline: "Bring it back now",
      text: f.deposit
        ? `There is no late fee. But ${f.owner} can report the item missing, and then you can lose ${f.deposit}.`
        : `There is no late fee. But ${f.owner} can report the item missing.`,
      due: { label: "Was due back on", at: f.endAt, unit: "day", late: true },
      step: move("RETURN_PENDING"),
    }),
    OWNER: (f) => ({
      whose: "renter",
      headline: `${f.renter} is late with your item`,
      text: `Call ${f.renter} first. If the item is back, record the return. If it isn't coming, report it missing below.`,
      due: { label: "Was due back on", at: f.endAt, unit: "day", late: true },
      step: move("RETURN_PENDING"),
    }),
    PLATFORM: (f) => ({
      whose: "renter",
      headline: `${f.renter} is late with UniShare's item`,
      text: "Call the renter first. Record the return if it is back, or report it missing below.",
      due: { label: "Was due back on", at: f.endAt, unit: "day", late: true },
      step: move("RETURN_PENDING"),
    }),
    ADMIN: (f) => ({
      whose: "renter",
      headline: `${f.renter} is late`,
      text: `${f.owner} can report the item missing. That opens a review for an admin.`,
      due: { label: "Was due back on", at: f.endAt, unit: "day", late: true },
    }),
  },

  CHECKING: {
    RENTER: (f) =>
      f.owes
        ? {
            whose: "you",
            headline: "Say how the item came back",
            text: f.otherAnswered
              ? `${f.owner} has answered. Your answer decides what happens next.`
              : `You and ${f.owner} both answer. Without an answer, an admin decides.`,
            due: { label: "Answer by", at: f.answerBy, unit: "time" },
            step: { kind: "condition" },
          }
        : {
            whose: "owner",
            headline: `Waiting for ${f.owner}'s answer`,
            text: f.deposit
              ? `You answered. If ${f.owner} says the item is fine, ${f.deposit} goes back to you.`
              : `You answered. If ${f.owner} says the item is fine, the rental is complete.`,
            due: { label: "Answer due by", at: f.answerBy, unit: "time" },
          },
    OWNER: (f) =>
      f.owes
        ? {
            whose: "you",
            headline: "Check your item and answer",
            text: f.otherAnswered
              ? `${f.renter} has answered. Your answer decides what happens next.`
              : `You and ${f.renter} both answer. Without an answer, an admin decides.`,
            due: { label: "Answer by", at: f.answerBy, unit: "time" },
            step: { kind: "condition" },
          }
        : {
            whose: "renter",
            headline: `Waiting for ${f.renter}'s answer`,
            text: `You answered. If ${f.renter} says it is fine too, your earnings are recorded.`,
            due: { label: "Answer due by", at: f.answerBy, unit: "time" },
          },
    PLATFORM: (f) =>
      f.owes
        ? {
            whose: "you",
            headline: "Check UniShare's item and answer",
            text: "UniShare and the renter both answer. Without an answer, an admin decides.",
            due: { label: "Answer by", at: f.answerBy, unit: "time" },
            step: { kind: "condition" },
          }
        : {
            whose: "renter",
            headline: `Waiting for ${f.renter} to answer`,
            text: `UniShare answered. If ${f.renter} says it is fine too, the rental is complete.`,
            due: { label: "Answer due by", at: f.answerBy, unit: "time" },
          },
    ADMIN: (f) => ({
      whose: "both",
      headline: "The item is back",
      text: `${f.owner} and ${f.renter} each say how it came back. If one stays silent, you review it.`,
      due: { label: "Answers due by", at: f.answerBy, unit: "time" },
    }),
  },

  SILENT: {
    RENTER: () => ({
      whose: "admin",
      headline: "An admin will review the return",
      text: "The 24 hours to answer are over. The deposit stays held until an admin decides.",
    }),
    OWNER: (f) => ({
      whose: "admin",
      headline: "An admin will review this return",
      text: `The 24 hours to answer are over. An admin decides what happens to ${f.renter}'s deposit.`,
    }),
    PLATFORM: () => ({
      whose: "admin",
      headline: "This return needs a review",
      text: "The 24 hours are over and not everyone answered. It joins the review list by itself.",
    }),
    ADMIN: (f) => ({
      whose: "admin",
      headline: "Nobody answered in time",
      text: `${f.owner} or ${f.renter} stayed silent for 24 hours. It joins the review list by itself.`,
    }),
  },

  SETTLING: {
    RENTER: () => ({
      whose: null,
      headline: "The deposit is decided",
      text: "The rental closes by itself. Your refund then joins the list our team sends.",
    }),
    OWNER: () => ({
      whose: null,
      headline: "The deposit is decided",
      text: "The rental closes by itself. Your earnings then join the next weekly payout.",
    }),
    PLATFORM: () => ({
      whose: null,
      headline: "The deposit is decided",
      text: "The rental closes by itself. A refund then appears in the money list.",
    }),
    ADMIN: () => ({
      whose: null,
      headline: "The deposit is decided",
      text: "The rental closes by itself, and the money to send appears in the money list.",
    }),
  },

  DISPUTED: {
    RENTER: (f) => ({
      whose: f.owes ? "you" : "admin",
      headline: f.owes ? "Tell the admin how it came back" : "An admin is reviewing this",
      text: f.owes
        ? `${reviewText(f, "renter")} You can still say how it came back, so the admin hears you too.`
        : `${reviewText(f, "renter")} You will see the decision here. The money stays held until then.`,
      ...(f.owes && {
        due: { label: "Answer by", at: f.answerBy, unit: "time" as const },
        step: { kind: "condition" as const },
      }),
    }),
    OWNER: (f) => ({
      whose: f.owes ? "you" : "admin",
      headline: f.owes ? "Tell the admin how it came back" : "An admin is reviewing this rental",
      text: f.owes
        ? `${reviewText(f, "owner")} Say how your item came back, so the admin hears you too.`
        : `${reviewText(f, "owner")} You will see the decision here. Nothing is paid out until then.`,
      ...(f.owes && {
        due: { label: "Answer by", at: f.answerBy, unit: "time" as const },
        step: { kind: "condition" as const },
      }),
    }),
    PLATFORM: (f) => ({
      whose: f.owes ? "you" : "admin",
      headline: f.owes
        ? "Say how UniShare's item came back"
        : "This UniShare rental needs a decision",
      text: f.owes
        ? `${reviewText(f)} An admin decides after your answer.`
        : `${reviewText(f)} An admin decides, with a reason both sides can read.`,
      ...(f.owes
        ? {
            due: { label: "Answer by", at: f.answerBy, unit: "time" as const },
            step: { kind: "condition" as const },
          }
        : { step: DECIDE }),
    }),
    ADMIN: (f) => ({
      whose: "admin",
      headline: `${f.owner} and ${f.renter} need a decision`,
      text: `${reviewText(f)} You decide, with a reason both sides can read.`,
      step: DECIDE,
    }),
  },

  COMPLETED: {
    RENTER: (f) => ({
      whose: null,
      headline: "This rental is complete",
      text:
        [f.refund && refundLine(f, "you"), f.kept && `${f.kept} of the deposit goes to ${f.owner}.`]
          .filter(Boolean)
          .join(" ") || "The item is back and nothing is left to do.",
      step: seeItem(f, "Rent it again"),
    }),
    OWNER: () => ({
      whose: null,
      headline: "Done. Your item is back",
      text: "Your earnings go out in a weekly payout, to the account in your settings.",
      step: { kind: "link", href: "/dashboard#earnings", label: "See your earnings" },
    }),
    PLATFORM: (f) => ({
      whose: null,
      headline: "Done. UniShare's item is back",
      text: f.refund ? refundLine(f, f.renter) : "The rent stays with UniShare. No payout is made.",
    }),
    ADMIN: (f) => ({
      whose: null,
      headline: "This rental is complete",
      text: `${f.owner} has the item back. Refunds and payouts are in the money list.`,
    }),
  },

  DECLINED: {
    RENTER: (f) => ({
      whose: null,
      headline: `${f.owner} said no to these days`,
      text: "You paid nothing. Ask for other days, or find another item.",
      step: seeItem(f, "Ask for other days"),
    }),
    OWNER: (f) => ({
      whose: null,
      headline: "You said no to this request",
      text: `${f.renter} was told. The days are free for other requests.`,
    }),
    PLATFORM: (f) => ({
      whose: null,
      headline: "UniShare said no to this request",
      text: `${f.renter} was told. The days are free for other requests.`,
    }),
    ADMIN: (f) => ({
      whose: null,
      headline: "This request was declined",
      text: `${f.renter} paid nothing. The days are free again.`,
    }),
  },

  UNANSWERED: {
    RENTER: (f) => ({
      whose: null,
      headline: `${f.owner} didn't answer in time`,
      text: "The request ended after 24 hours. You paid nothing. You can ask again.",
      step: seeItem(f, "Ask again"),
    }),
    OWNER: (f) => ({
      whose: null,
      headline: "You didn't answer in time",
      text: `${f.renter}'s request ended after 24 hours. They can ask again.`,
    }),
    PLATFORM: (f) => ({
      whose: null,
      headline: "No admin answered in time",
      text: `${f.renter}'s request ended after 24 hours. They can ask again.`,
    }),
    ADMIN: (f) => ({
      whose: null,
      headline: `${f.owner} didn't answer in time`,
      text: `${f.renter}'s request ended after 24 hours. Nothing was paid.`,
    }),
  },

  UNPAID: {
    RENTER: (f) => ({
      whose: null,
      headline: "The time to pay ran out",
      text: f.refund
        ? `Your payment arrived too late. ${refundLine(f, "you")}`
        : "The days were released. You paid nothing. You can ask for them again.",
      step: seeItem(f, "Ask again"),
    }),
    OWNER: (f) => ({
      whose: null,
      headline: `${f.renter} didn't pay in time`,
      text: "The days are free again for other requests.",
    }),
    PLATFORM: (f) => ({
      whose: null,
      headline: `${f.renter} didn't pay in time`,
      text: f.refund
        ? `A payment arrived too late. ${refundLine(f, f.renter)}`
        : "The days of UniShare's item are free again.",
    }),
    ADMIN: (f) => ({
      whose: null,
      headline: `${f.renter} didn't pay in time`,
      text: f.refund
        ? `A payment arrived too late. ${refundLine(f, f.renter)}`
        : `${f.owner}'s item is free again on these days.`,
    }),
  },

  WITHDRAWN: {
    RENTER: (f) => ({
      whose: null,
      headline: "You withdrew this request",
      text: f.refund
        ? `A payment arrived after that. ${refundLine(f, "you")}`
        : "You paid nothing. You can ask again at any time.",
      step: seeItem(f),
    }),
    OWNER: (f) => ({
      whose: null,
      headline: `${f.renter} withdrew this request`,
      text: "You don't need to do anything. The days are free again.",
    }),
    PLATFORM: (f) => ({
      whose: null,
      headline: `${f.renter} withdrew this request`,
      text: "Nothing to do. The days of UniShare's item are free again.",
    }),
    ADMIN: (f) => ({
      whose: null,
      headline: `${f.renter} withdrew this request`,
      text: f.refund
        ? `A payment arrived after that. ${refundLine(f, f.renter)}`
        : `${f.owner}'s item is free again on these days.`,
    }),
  },

  CANCELLED: {
    RENTER: (f) => ({
      whose: null,
      headline: whoCancelled(f, "renter"),
      text: refundLine(f, "you"),
      step: seeItem(f),
    }),
    OWNER: (f) => ({
      whose: null,
      headline: whoCancelled(f, "owner"),
      text: f.refund
        ? `${f.renter} gets everything back, so there are no earnings from these days.`
        : `${f.renter} had not paid. The days are free again.`,
    }),
    PLATFORM: (f) => ({
      whose: null,
      headline: whoCancelled(f, null),
      text: f.refund
        ? `${refundLine(f, f.renter)} UniShare earns nothing from these days.`
        : "Nothing was paid. The days of UniShare's item are free again.",
    }),
    ADMIN: (f) => ({
      whose: null,
      headline: whoCancelled(f, null),
      text: f.refund ? refundLine(f, f.renter) : "Nothing was paid, so nobody is owed anything.",
    }),
  },
};

/** Everything a page needs to say about `rental` to `user` right now. */
export function rentalTurn(
  rental: Rental,
  user: { id: string; role?: string | null } | null | undefined,
  now: number = Date.now(),
): Turn {
  const viewer = viewerOf(rental, actorFor(rental, user));
  const stage = stageOf(rental, now);
  const facts = factsOf(rental, viewer, now);
  const cell = TURNS[stage][viewer](facts);
  return {
    ...cell,
    stage,
    viewer,
    status: stage === "UNANSWERED" || stage === "UNPAID" ? "EXPIRED" : rental.status,
    turn: turnLabel(cell.whose, facts),
  };
}

function turnLabel(whose: Whose, f: Facts) {
  switch (whose) {
    case "you":
      return "Your turn";
    case "renter":
      return `${f.renter}'s turn`;
    case "owner":
      return `${f.owner}'s turn`;
    case "both":
      return "Both sides' turn";
    case "admin":
      return "An admin's turn";
    default:
      return null;
  }
}

/** Nothing more will happen, except money our team still sends. */
const OVER: readonly Stage[] = [
  "COMPLETED",
  "DECLINED",
  "UNANSWERED",
  "UNPAID",
  "WITHDRAWN",
  "CANCELLED",
];
export const isOver = (stage: Stage) => OVER.includes(stage);
