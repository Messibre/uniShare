// What a side may report about a paid rental, when, and what it causes. The
// rules are in lib/rentals/reports.ts; the server checks them all again.

import type { Rental } from "@/lib/hooks/useRentals";
import { formatMoney } from "@/lib/money";
import { canObjectToHandover, HANDOVER_OBJECTION_MS } from "@/lib/rentals/transitions";
import { formatDateTime } from "@/lib/utils/format";
import { shortNames } from "./names";
import { priceOf } from "./payment-view";
import type { Turn } from "./turn";

export type Report = {
  kind: "RESCHEDULE" | "SECOND_NO_SHOW" | "OBJECTION" | "MISSING";
  /** When this row applies, in the words of the person it happened to. */
  problem: string;
  causes: string;
  button: string;
  question: string;
  noteLabel: string;
  action: string;
  done: string;
};

export function reportsFor(
  rental: Rental,
  { viewer, stage }: Pick<Turn, "viewer" | "stage">,
  now: number,
): Report[] {
  if (viewer === "ADMIN") return [];
  const isRenter = viewer === "RENTER";
  const platform = rental.item?.ownerType === "PLATFORM";
  const names = shortNames(rental);
  const other = isRenter
    ? (names.owner ?? "The owner")
    : (names.renter ?? "The renter");
  const list: Report[] = [];

  if (stage === "MEETING" && !rental.rescheduledAt) {
    list.push({
      kind: "RESCHEDULE",
      problem: `${other} didn't come`,
      causes: `Move the rental to new days. The length and the price stay the same. This works once; next time an admin decides. We don't message ${other} about it, so agree on the days first.`,
      button: "Report a no-show",
      question: `${other} didn't come?`,
      noteLabel: "What happened?",
      action: "Move the days",
      done: "The rental has new days",
    });
  }
  if (stage === "MEETING" && rental.rescheduledAt) {
    list.push({
      kind: "SECOND_NO_SHOW",
      problem: `${other} didn't come again`,
      causes:
        "The days were already moved once, so an admin decides now. The money stays held until then. Nobody loses anything by itself.",
      button: "Report a no-show",
      question: `${other} didn't come again?`,
      noteLabel: "What happened?",
      action: "Send to an admin",
      done: "Sent to an admin",
    });
  }
  if (isRenter && canObjectToHandover(rental, now)) {
    const until = formatDateTime(new Date(Date.parse(rental.handoverAt!) + HANDOVER_OBJECTION_MS));
    list.push({
      kind: "OBJECTION",
      problem: "Something was wrong at the handover",
      causes: `You can say so until ${until}. An admin then decides: the rental goes on, or it is cancelled and you get all ${formatMoney(rental.totalPrice)} back.`,
      button: "Object to the handover",
      question: "What was wrong at the handover?",
      noteLabel: "What went wrong?",
      action: "Send objection",
      done: "Objection sent to an admin",
    });
  }
  if (!isRenter && stage === "OVERDUE") {
    const { deposit } = priceOf(rental);
    const amount = deposit ? `the ${formatMoney(deposit)} deposit` : "the deposit";
    list.push({
      kind: "MISSING",
      problem: "The item isn't coming back",
      causes: `An admin looks into it first. If the item stays missing, ${amount} goes to ${platform ? "UniShare" : "you"}. You can't take the report back.`,
      button: "Report it missing",
      question: "Report the item as missing?",
      noteLabel: "What happened?",
      action: "Send to an admin",
      done: "Sent to an admin",
    });
  }
  return list;
}
