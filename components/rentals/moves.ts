// The buttons that move a rental on, and what each one asks before it does.
// lib/rentals/transitions.ts decides who may; this only says it in words.

import type { Rental } from "@/lib/hooks/useRentals";
import { formatMoney } from "@/lib/money";
import {
  actionsFor,
  actorFor,
  hasStarted,
  type Actor,
  type UserAction,
} from "@/lib/rentals/transitions";
import { shortNames } from "./names";
import { isOver, type Turn } from "./turn";

/** What the button says, while it works, and once it is done. */
export const MOVES: Record<UserAction, { label: string; busy: string; done: string }> = {
  AWAITING_PAYMENT: {
    label: "Approve request",
    busy: "Approving…",
    done: "Approved. The days are held for payment.",
  },
  DECLINED: { label: "Decline request", busy: "Declining…", done: "Request declined" },
  WITHDRAWN: { label: "Withdraw request", busy: "Withdrawing…", done: "Request withdrawn" },
  CANCELLED: { label: "Cancel rental", busy: "Cancelling…", done: "Rental cancelled" },
  ACTIVE: { label: "Confirm handover", busy: "Confirming…", done: "Handover confirmed" },
  RETURN_PENDING: { label: "Record the return", busy: "Recording…", done: "Return recorded" },
};

/** Every move the viewer may ask for now. A lapsed or finished rental has none. */
export function movesFor(rental: Rental, actor: Actor | null, turn: Turn, now: number): UserAction[] {
  if (isOver(turn.stage)) return [];
  // An open review ends with a decision on the review page, which also settles
  // the money. A plain move from here would leave the review open.
  if (rental.status === "DISPUTED") return [];
  return actionsFor(rental.status, actor).filter(
    // The server refuses a handover before the first day.
    (to) => to !== "ACTIVE" || hasStarted(rental, now),
  );
}

/**
 * The moves split over the page: `answer` stands beside the main step, the
 * rest are listed further down with what they cause.
 */
export function splitMoves(
  rental: Rental,
  user: Parameters<typeof actorFor>[1],
  turn: Turn,
  now: number,
) {
  const all = movesFor(rental, actorFor(rental, user), turn, now);
  const step = turn.step?.kind === "move" ? turn.step.to : null;
  const answer = step === "AWAITING_PAYMENT" && all.includes("DECLINED") ? ("DECLINED" as const) : null;
  return { answer, others: all.filter((to) => to !== step && to !== answer) };
}

export type Question = { title: string; body: string; keep: string; danger: boolean };

/** What to ask before a move that can't be undone. Approving needs no question. */
export function questionFor(
  to: Exclude<UserAction, "AWAITING_PAYMENT">,
  rental: Rental,
  { viewer }: Pick<Turn, "viewer">,
): Question {
  const renter = shortNames(rental).renter ?? "The renter";
  const item = rental.item?.name ?? "this item";
  const total = formatMoney(rental.totalPrice);
  const isRenter = viewer === "RENTER";
  const paid = rental.status === "CONFIRMED";
  const openCheckout = rental.payments?.some((p) => p.status === "PENDING");

  switch (to) {
    case "DECLINED":
      return {
        title: `Decline ${renter}'s request?`,
        body: `${renter} is told that you said no. Nothing was paid, so there is nothing to refund. You can't undo this.`,
        keep: "Keep request",
        danger: true,
      };
    case "WITHDRAWN":
      return {
        title: `Withdraw your request for ${item}?`,
        body: openCheckout
          ? "The held days are released. If a payment you started still arrives, you get all of it back. You can't undo this."
          : "You paid nothing, so there is nothing to refund. Any held days are released. You can't undo this.",
        keep: "Keep request",
        danger: true,
      };
    case "CANCELLED":
      return {
        title: `Cancel the rental of ${item}?`,
        body: !paid
          ? `${renter} has not paid, so there is nothing to refund. The held days are released. You can't undo this.`
          : isRenter
            ? `You get all ${total} back: rent and deposit. Our team sends refunds by hand. You can't undo this.`
            : `${renter} gets all ${total} back: rent and deposit. ${
                viewer === "OWNER"
                  ? "You earn nothing for these days, and admins see how many paid rentals an owner cancelled."
                  : "Our team sends refunds by hand."
              } You can't undo this.`,
        keep: "Keep rental",
        danger: true,
      };
    case "ACTIVE":
      return {
        title: `Does ${renter} have the item now?`,
        body: `Confirm only after you handed it over. ${renter} then has 24 hours to say if something was wrong. You can't undo this.`,
        keep: "Not yet",
        danger: false,
      };
    case "RETURN_PENDING":
      return {
        title: isRenter ? "Does the owner have it back?" : "Do you have the item back?",
        body: `Record it only when the item is back. Both sides then have 24 hours to say how it came back.${
          Date.parse(rental.endDate) > Date.now() ? " Unused days are not refunded." : ""
        } You can't undo this.`,
        keep: "Not yet",
        danger: false,
      };
  }
}
