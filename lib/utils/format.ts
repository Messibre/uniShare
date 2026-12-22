// Every date is shown in Addis Ababa time, day before month. Rental dates are
// stored as midnight UTC, which is 3 in the morning there: the same day.
const ZONE = "Africa/Addis_Ababa";

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: ZONE,
});
const DAY = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: ZONE,
});
const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: ZONE,
});

/** "25 Dec 2026" */
export function formatDate(date: string | Date): string {
  return DATE.format(new Date(date));
}

/** "Fri, 25 Dec" */
export function formatDay(date: string | Date): string {
  return DAY.format(new Date(date));
}

/** "25 Dec 2026, 14:30" */
export function formatDateTime(date: string | Date): string {
  return DATE_TIME.format(new Date(date));
}

/** "25 – 28 Dec 2026", repeating the month and year only when they change. */
export function formatDateRange(start: string | Date, end: string | Date): string {
  const [startDay, startMonth, startYear] = formatDate(start).split(" ");
  const [endDay, endMonth, endYear] = formatDate(end).split(" ");
  const from =
    startYear !== endYear
      ? `${startDay} ${startMonth} ${startYear}`
      : startMonth !== endMonth
        ? `${startDay} ${startMonth}`
        : startDay;
  return `${from} – ${endDay} ${endMonth} ${endYear}`;
}

/** "in 5 h", "in 40 min", "in 3 days", or "now" once `to` has passed. */
export function formatTimeLeft(to: string | Date, now: Date | number = Date.now()): string {
  const minutes = Math.floor((new Date(to).getTime() - new Date(now).getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `in ${minutes} min`;
  if (minutes < 48 * 60) return `in ${Math.floor(minutes / 60)} h`;
  return `in ${Math.floor(minutes / (24 * 60))} days`;
}

export function pluralize(
  count: number,
  singular: string,
  plural?: string,
): string {
  return `${count} ${count === 1 ? singular : plural || singular + "s"}`;
}

export function getInitials(fullName: string): string {
  return fullName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}
