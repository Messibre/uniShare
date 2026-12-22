import type { Rental } from "@/lib/hooks/useRentals";
import { addDays } from "@/lib/utils/calendar";
import { cn } from "@/lib/utils";
import { BARS, trackOf } from "./days";
import type { Stage } from "./turn";

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });

const percent = (days: number, length: number) => `${(days / length) * 100}%`;

/** How much of the flag hangs left of its line. Near an end it hangs to one side, so it stays whole. */
const flagSide = (share: number) => (share < 0.08 ? 0 : share > 0.92 ? 1 : 0.5);

/** The day names over a line of days, thinned out until they fit. */
export function DayNames({
  first,
  length,
  today,
}: {
  first: string;
  length: number;
  /** Where today is. Its flag stands in for the day's name. */
  today: number | null;
}) {
  // About 7 names fit a phone and 14 a wide board. The board can be narrow on
  // a wide screen, so its own width decides.
  const narrow = Math.ceil(length / 7);
  const wide = Math.ceil(length / 14);
  // The "Today" flag takes about an eighth of a phone's width. It stands in for
  // any day name it would cover.
  const flag = 0.13 * length;
  const covered = (i: number) => {
    if (today === null) return false;
    const from = today - flag * flagSide(today / length);
    return i + 0.07 * length > from && i + 0.01 * length < from + flag;
  };
  const shown = Array.from({ length }, (_, i) => i).filter((i) => i % narrow === 0 || i % wide === 0);
  return (
    <div className="@container absolute inset-0 border-r border-outline">
      {shown.map((i) => {
        const day = new Date(`${addDays(first, i)}T00:00:00Z`);
        return (
          <span
            key={i}
            className={cn(
              "absolute inset-y-0 border-l border-outline pt-1 pl-1 text-label-sm font-normal whitespace-nowrap text-on-surface-variant @3xl:pl-2",
              i % narrow !== 0 && "@max-3xl:hidden",
              i % wide !== 0 && "@3xl:hidden",
            )}
            style={{ left: percent(i, length) }}
          >
            {!covered(i) && (
              <>
                <span className="@max-md:hidden">{WEEKDAY.format(day)} </span>
                <span className="tabular">{day.getUTCDate()}</span>
              </>
            )}
          </span>
        );
      })}
    </div>
  );
}

/** The black line through now, with its flag above the days. */
export function TodayLine({ at, length, flag = true }: { at: number; length: number; flag?: boolean }) {
  return (
    <span
      className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-on-surface"
      style={{ left: percent(at, length) }}
    >
      {flag && (
        <span
          className={cn(
            "absolute top-0 rounded-sm bg-on-surface px-1.5 py-0.5 text-label-sm text-surface",
            { 0: "left-0", 0.5: "left-1/2 -translate-x-1/2", 1: "right-0" }[
              flagSide(at / length)
            ],
          )}
        >
          Today
        </span>
      )}
    </span>
  );
}

/** One rental on its line of days: asked, held, booked or over, and today. */
export function DayTrack({
  rental,
  stage,
  now,
}: {
  rental: Pick<Rental, "startDate" | "endDate">;
  stage: Stage;
  now: number;
}) {
  const { first, length, start, end, late, today } = trackOf(rental, stage, now);
  const bar = BARS[stage];
  const share = (end - start) / length;
  // The today line must not run through the bar's name, so the name starts
  // after the line while the longer part of the bar is still ahead.
  const passed = today === null ? 0 : (today - start) / (end - start);
  const nameAt = passed > 0 && passed < 0.5 ? passed : 0;
  // The names of the days are drawn only: the page says the dates in words.
  return (
    <div aria-hidden="true" className="relative h-25 overflow-x-clip sm:h-29">
      <DayNames first={first} length={length} today={today} />
      <div className="absolute inset-x-0 top-8 bottom-0 border-y border-outline">
        <span
          className="absolute inset-y-3 px-[3px]"
          style={{ left: percent(start, length), width: percent(end - start, length) }}
        >
          <span
            className="hold flex h-full items-center px-1.5 sm:px-2"
            data-state={bar.state}
            data-tone={bar.neutral ? "neutral" : undefined}
          >
            <span
              className={cn(
                // The state is also in words above, so a short bar goes without.
                share * (1 - nameAt) < 0.22 && "max-sm:hidden",
                share * (1 - nameAt) < 0.09 && "hidden",
                "rounded-sm px-1.5 py-0.5 text-label-sm whitespace-nowrap",
                bar.state === "booked"
                  ? bar.neutral
                    ? "text-on-surface"
                    : "text-on-primary-container"
                  : "bg-surface text-on-surface",
              )}
              style={{ marginLeft: percent(nameAt, 1) }}
            >
              {bar.label}
            </span>
          </span>
        </span>
        <span
          className="absolute inset-y-3 px-[3px]"
          style={{ left: percent(end, length), width: percent(1, length) }}
        >
          <span className="flex h-full items-end justify-center rounded-[6px] border border-dashed border-input pb-0.5 text-label-sm font-normal text-on-surface-variant">
            <span
              className={cn(
                length > 6 && "max-sm:hidden",
                // The today line would run through it.
                (length > 20 || (today !== null && today > end && today < end + 1)) && "hidden",
              )}
            >
              Return
            </span>
          </span>
        </span>
        {late > 0 && today !== null && (
          <span
            className="absolute inset-y-3 pl-[3px]"
            style={{
              left: percent(end + 1, length),
              width: percent(Math.max(0.2, today - end - 1), length),
            }}
          >
            <span
              className="hold block h-full rounded-r-none border-r-0"
              data-state="held"
              style={{ "--hold": "var(--error)" } as React.CSSProperties}
            />
          </span>
        )}
      </div>
      {today !== null && <TodayLine at={today} length={length} />}
    </div>
  );
}
