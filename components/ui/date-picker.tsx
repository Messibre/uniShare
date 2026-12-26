"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  addDays,
  addMonths,
  canEndOn,
  canStartOn,
  isTaken,
  monthGrid,
  todayKey,
  type DayKey,
  type UnavailableRange,
} from "@/lib/utils/calendar";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LONG = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const MONTH = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const ARROWS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

export type DateRange = { start: DayKey | null; end: DayKey | null };

type Props = {
  /** First day that can be picked. */
  min: DayKey;
  /** Days someone else has the item. Shown hatched and not selectable. */
  unavailable?: readonly UnavailableRange[];
  /** Names the calendar for screen readers. */
  label: string;
  className?: string;
} & (
  | {
      mode: "range";
      value: DateRange;
      onChange: (value: DateRange) => void;
    }
  | {
      mode: "single";
      value: DayKey | null;
      onChange: (value: DayKey) => void;
    }
);

/**
 * A month of days. In range mode the first press picks the start and the
 * second the return day; the days between draw the same solid bar as a
 * booking everywhere else in the app. The return day is outlined, not filled,
 * because it isn't charged.
 */
export function DatePicker(props: Props) {
  const { min, unavailable = [], label, className } = props;
  const range: DateRange =
    props.mode === "range" ? props.value : { start: props.value, end: null };
  const [focused, setFocused] = useState<DayKey>(range.start ?? min);
  const [month, setMonth] = useState<DayKey>(`${(range.start ?? min).slice(0, 7)}-01`);
  const grid = useRef<HTMLTableElement>(null);
  const moveFocus = useRef(false);
  const today = todayKey();

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus();
  }, [focused, month]);

  const pickingEnd = props.mode === "range" && !!range.start && !range.end;

  const selectable = (key: DayKey) =>
    canStartOn(key, min, unavailable) ||
    (pickingEnd && canEndOn(range.start!, key, unavailable));

  const pick = (key: DayKey) => {
    if (!selectable(key)) return;
    setFocused(key);
    if (props.mode === "single") {
      props.onChange(key);
      return;
    }
    if (pickingEnd && canEndOn(range.start!, key, unavailable)) {
      props.onChange({ start: range.start, end: key });
    } else {
      props.onChange({ start: key, end: null });
    }
  };

  const goToMonth = (next: DayKey) => {
    setMonth(next);
    setFocused(next < min ? min : next);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    let next: DayKey | null = null;
    if (event.key in ARROWS) next = addDays(focused, ARROWS[event.key]);
    else if (event.key === "PageUp" || event.key === "PageDown") {
      next = addMonths(focused, event.key === "PageUp" ? -1 : 1);
    } else if (event.key === "Home" || event.key === "End") {
      // The Monday or the Sunday of this week.
      const weekday = (new Date(focused).getUTCDay() + 6) % 7;
      next = addDays(focused, event.key === "Home" ? -weekday : 6 - weekday);
    }
    if (!next) return;
    event.preventDefault();
    if (next < min) next = min;
    moveFocus.current = true;
    setFocused(next);
    setMonth(`${next.slice(0, 7)}-01`);
  };

  const describe = (key: DayKey) => {
    const parts = [LONG.format(new Date(key))];
    if (key === range.start) parts.push(props.mode === "range" ? "first day" : "selected");
    if (key === range.end) parts.push("return day");
    if (key >= min && isTaken(key, unavailable)) parts.push("booked");
    return parts.join(", ");
  };

  const previous = addMonths(month, -1);
  const canGoBack = addMonths(previous, 1) > min;
  // The roving tab stop: one day in the shown month can always take focus.
  const tabStop = focused.slice(0, 7) === month.slice(0, 7) ? focused : month;

  // Weeks that are over have nothing to pick, so the month starts at this one.
  const weeks = monthGrid(month).filter((week) => week.some((key) => key && key >= min));

  return (
    <div className={cn("w-full max-w-sm select-none", className)}>
      <div className="mb-1 flex items-center justify-between">
        <p className="text-label-md font-semibold text-on-surface" aria-live="polite">
          {MONTH.format(new Date(month))}
        </p>
        <div className="flex">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Previous month"
            disabled={!canGoBack}
            onClick={() => goToMonth(previous)}
            className="disabled:bg-transparent disabled:opacity-40"
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Next month"
            onClick={() => goToMonth(addMonths(month, 1))}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>

      <table
        ref={grid}
        role="grid"
        aria-label={label}
        className="w-full table-fixed border-collapse"
        onKeyDown={onKeyDown}
      >
        <thead>
          <tr>
            {WEEKDAYS.map((day) => (
              <th
                key={day}
                scope="col"
                className="h-8 text-label-sm font-normal text-on-surface-variant"
              >
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((key, d) => {
                if (!key) return <td key={d} />;
                const enabled = selectable(key);
                const taken = key >= min && isTaken(key, unavailable);
                const isStart = key === range.start;
                const isEnd = key === range.end;
                const booked = !!range.start && !!range.end && key >= range.start && key < range.end;
                return (
                  <td
                    key={d}
                    className="p-0 py-0.5"
                    aria-selected={isStart || isEnd || booked || undefined}
                  >
                    <button
                      type="button"
                      data-day={key}
                      aria-label={describe(key)}
                      aria-disabled={!enabled || undefined}
                      aria-current={key === today ? "date" : undefined}
                      tabIndex={key === tabStop ? 0 : -1}
                      onClick={() => pick(key)}
                      onFocus={() => setFocused(key)}
                      className={cn(
                        "relative flex h-11 w-full lg:h-9 items-center justify-center rounded-md border border-transparent text-body-sm tabular transition-colors focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                        enabled
                          ? "text-on-surface hover:bg-surface-container-high"
                          : "cursor-not-allowed text-on-surface-variant/60",
                        taken && "hatch rounded-none line-through",
                        (booked || isStart) &&
                          "bg-primary-container font-semibold text-on-primary-container hover:bg-primary-container",
                        booked && !isStart && "rounded-l-none",
                        booked && "rounded-r-none",
                        isEnd &&
                          "rounded-l-none border-primary-container bg-transparent font-semibold text-on-surface no-underline",
                        key === today &&
                          "after:absolute after:bottom-1.5 after:size-1 after:rounded-full after:bg-current",
                      )}
                    >
                      {Number(key.slice(8))}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
