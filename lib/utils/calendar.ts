// Calendar days as "YYYY-MM-DD" keys. Rentals are stored at midnight UTC, so
// all arithmetic here is UTC and a key never drifts with the device's zone.

export type DayKey = string;

/** Half-open: the item is free again on `endDate`, so a rental may start then. */
export type UnavailableRange = { startDate: string; endDate: string };

const MS_PER_DAY = 86_400_000;
const at = (key: DayKey) => Date.parse(`${key}T00:00:00.000Z`);

export function dayKey(date: string | Date | number): DayKey {
  return new Date(date).toISOString().slice(0, 10);
}

/** Today's date in Addis Ababa, whatever the device's clock zone is. */
export function todayKey(now: Date = new Date()): DayKey {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Addis_Ababa" }).format(now);
}

export function addDays(key: DayKey, days: number): DayKey {
  return dayKey(at(key) + days * MS_PER_DAY);
}

export function daysBetween(start: DayKey, end: DayKey): number {
  return Math.round((at(end) - at(start)) / MS_PER_DAY);
}

export function addMonths(month: DayKey, count: number): DayKey {
  const d = new Date(at(`${month.slice(0, 7)}-01`));
  d.setUTCMonth(d.getUTCMonth() + count);
  return dayKey(d);
}

/** The days of a month in weeks from Monday; null pads the first and last week. */
export function monthGrid(month: DayKey): (DayKey | null)[][] {
  const first = `${month.slice(0, 7)}-01`;
  const lead = (new Date(at(first)).getUTCDay() + 6) % 7;
  const length = daysBetween(first, addMonths(first, 1));
  const cells: (DayKey | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length }, (_, i) => addDays(first, i)),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/** True when someone else has the item, or an admin blocked it, on that day. */
export function isTaken(key: DayKey, ranges: readonly UnavailableRange[]) {
  return ranges.some((r) => dayKey(r.startDate) <= key && key < dayKey(r.endDate));
}

/** The last day a rental starting on `start` may end: the next booking's first day. */
export function latestEnd(start: DayKey, ranges: readonly UnavailableRange[]): DayKey | null {
  const next = ranges
    .map((r) => dayKey(r.startDate))
    .filter((s) => s > start)
    .sort()[0];
  return next ?? null;
}

export function canStartOn(key: DayKey, min: DayKey, ranges: readonly UnavailableRange[]) {
  return key >= min && !isTaken(key, ranges);
}

export function canEndOn(start: DayKey, key: DayKey, ranges: readonly UnavailableRange[]) {
  const latest = latestEnd(start, ranges);
  return key > start && (latest === null || key <= latest);
}
