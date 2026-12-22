import { dayKey, daysBetween, todayKey } from "@/lib/utils/calendar";
import { formatDate, formatDateTime, formatDay, pluralize } from "@/lib/utils/format";
import { timeLeft } from "./payment-view";
import type { Due } from "./turn";

export type DueText = {
  /** The exact day or time: "Today, 18:05", "Fri, 25 Dec". */
  at: string;
  /** What is left of it: "5 hours 2 minutes left", "3 days late". */
  left: string;
  /** Close or past: worth a warning colour. */
  soon: boolean;
};

const HOUR = 3_600_000;

export function dueText({ at, unit, late }: Due, now: number): DueText {
  const today = todayKey(new Date(now));
  if (unit === "day") {
    const days = daysBetween(today, dayKey(at));
    return {
      at: formatDay(at),
      left:
        days === 0
          ? "Today"
          : days === 1
            ? "Tomorrow"
            : days < 0
              ? `${pluralize(-days, "day")} ${late ? "late" : "ago"}`
              : `In ${days} days`,
      soon: days <= 0,
    };
  }
  const left = timeLeft(at, now);
  const day = todayKey(at);
  const time = formatDateTime(at).split(", ")[1];
  const offset = daysBetween(today, day);
  return {
    at: `${offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : formatDate(at)}, ${time}`,
    left: left ? `${left} left` : "Time is up",
    soon: at.getTime() - now < 3 * HOUR,
  };
}
