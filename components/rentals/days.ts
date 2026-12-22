// A rental as days on a line: where its bar starts and ends, how it is drawn,
// and where today falls. Shared by the rental page and the dashboard board.

import type { Rental } from "@/lib/hooks/useRentals";
import { addDays, dayKey, daysBetween, type DayKey } from "@/lib/utils/calendar";
import type { Stage } from "./turn";

export type Bar = {
  state: "asked" | "held" | "booked" | "closed";
  /** Grey instead of orange: it happened, and it is over. */
  neutral?: boolean;
  label: string;
};

export const BARS: Record<Stage, Bar> = {
  REQUESTED: { state: "asked", label: "Asked" },
  HELD: { state: "held", label: "Held" },
  BOOKED: { state: "booked", label: "Booked" },
  MEETING: { state: "booked", label: "Booked" },
  ON_RENT: { state: "booked", label: "On rent" },
  OVERDUE: { state: "booked", label: "On rent" },
  CHECKING: { state: "booked", neutral: true, label: "Returned" },
  SILENT: { state: "booked", neutral: true, label: "Returned" },
  SETTLING: { state: "booked", neutral: true, label: "Returned" },
  DISPUTED: { state: "booked", neutral: true, label: "In review" },
  COMPLETED: { state: "booked", neutral: true, label: "Over" },
  DECLINED: { state: "closed", label: "Declined" },
  UNANSWERED: { state: "closed", label: "Expired" },
  UNPAID: { state: "closed", label: "Expired" },
  WITHDRAWN: { state: "closed", label: "Withdrawn" },
  CANCELLED: { state: "closed", label: "Cancelled" },
};

const DAY = 86_400_000;
/** Addis Ababa is three hours ahead of UTC all year. */
const ADDIS = 3 * 3_600_000;

/** Where `now` falls, in days from the start of `first`, on Addis Ababa's clock. */
export function position(first: DayKey, now: number) {
  return (now + ADDIS - Date.parse(`${first}T00:00:00.000Z`)) / DAY;
}

export type Track = {
  first: DayKey;
  /** How many days the line shows. */
  length: number;
  start: number;
  /** The return day. It isn't charged, so the bar stops before it. */
  end: number;
  /** Days past the return day while the item is still out. */
  late: number;
  /** Where today is, or null when it is too far away to draw. */
  today: number | null;
};

/** Longest line that still shows today; past it the rental is drawn alone. */
const MAX_WITH_TODAY = 31;

/** The rental page's line: the rental, a day of air on each side, and today. */
export function trackOf(rental: Pick<Rental, "startDate" | "endDate">, stage: Stage, now: number): Track {
  const start = dayKey(rental.startDate);
  const end = dayKey(rental.endDate);
  const today = addDays(start, Math.floor(position(start, now)));
  let first = addDays(start, -1);
  let last = addDays(end, 1);
  const from = today < first ? today : first;
  const to = today > last ? today : last;
  const showToday = daysBetween(from, to) + 1 <= MAX_WITH_TODAY;
  if (showToday) {
    first = from;
    last = to;
  }
  // A short line would draw a one-day rental as a slab.
  while (daysBetween(first, last) + 1 < 7) last = addDays(last, 1);
  return {
    first,
    length: daysBetween(first, last) + 1,
    start: daysBetween(first, start),
    end: daysBetween(first, end),
    late: stage === "OVERDUE" && showToday ? Math.max(0, daysBetween(end, today)) : 0,
    today: showToday ? position(first, now) : null,
  };
}

/** Part of a bar inside a window of `length` days from `first`; null when outside it. */
export function clip(first: DayKey, length: number, start: string, end: string) {
  const from = daysBetween(first, dayKey(start));
  const to = daysBetween(first, dayKey(end));
  if (to <= 0 || from >= length) return null;
  return {
    from: Math.max(0, from),
    to: Math.min(length, to),
    cutLeft: from < 0,
    cutRight: to > length,
  };
}

