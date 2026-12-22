import { addDays, dayKey, daysBetween, todayKey, type DayKey } from "@/lib/utils/calendar";
import { formatDate } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

const BACK = 7;
const DAYS = 21;

/** How a rental's days are drawn in each state. */
const DRAWN: Record<string, { state: "asked" | "held" | "booked" | "closed"; over?: boolean }> = {
  REQUESTED: { state: "asked" },
  AWAITING_PAYMENT: { state: "held" },
  CONFIRMED: { state: "booked" },
  ACTIVE: { state: "booked" },
  OVERDUE: { state: "booked" },
  RETURN_PENDING: { state: "booked", over: true },
  DISPUTED: { state: "booked", over: true },
  COMPLETED: { state: "booked", over: true },
};

/** Day `from` to day `to` on a line that starts at `first`, cut to its edges. */
function place(first: DayKey, days: number, from: DayKey, to: DayKey) {
  const left = Math.max(0, daysBetween(first, from));
  const right = Math.min(days, daysBetween(first, to));
  if (right <= left) return null;
  return {
    left: `calc(${(left / days) * 100}% + 1px)`,
    width: `calc(${((right - left) / days) * 100}% - 2px)`,
  };
}

function Bar({ style, late, state, over }: {
  style: { left: string; width: string } | null;
  late?: boolean;
  state: "asked" | "held" | "booked" | "closed";
  over?: boolean;
}) {
  if (!style) return null;
  return (
    <span
      className="hold absolute inset-y-1.5"
      data-state={state}
      data-tone={over ? "neutral" : undefined}
      style={late ? ({ ...style, "--hold": "var(--error)" } as React.CSSProperties) : style}
    />
  );
}

/**
 * Three weeks on a line, the same three on every row: one behind today, two
 * ahead. Days past the agreed end that the item is still out are hatched red.
 * Only a drawing: the dates and the state are always next to it in words.
 */
export function RentalTrack({
  status,
  startDate,
  endDate,
}: {
  status: string;
  startDate: string;
  endDate: string;
}) {
  const today = todayKey();
  const first = addDays(today, -BACK);
  const { state, over } = DRAWN[status] ?? { state: "closed" as const };
  const end = dayKey(endDate);
  const out = (status === "ACTIVE" || status === "OVERDUE") && end < today;
  return (
    <div aria-hidden="true" className="relative h-7">
      <Weeks />
      <Bar style={place(first, DAYS, dayKey(startDate), end)} state={state} over={over} />
      {out && <Bar style={place(first, DAYS, end, addDays(today, 1))} state="held" late />}
    </div>
  );
}

function Weeks() {
  return (
    <>
      {[0, 7, 14, 21].map((day) => (
        <span
          key={day}
          className={cn(
            "absolute inset-y-0 w-px",
            day === BACK ? "z-10 w-0.5 bg-on-surface" : "bg-outline",
          )}
          style={{ left: `${((day === BACK ? BACK + 0.5 : day) / DAYS) * 100}%` }}
        />
      ))}
    </>
  );
}

/** The days above the column of tracks. */
export function TrackScale() {
  const today = todayKey();
  const label = (offset: number) => formatDate(addDays(today, offset)).split(" ").slice(0, 2).join(" ");
  return (
    <div aria-hidden="true" className="relative h-5 font-normal">
      <span className="absolute left-0 max-lg:hidden">{label(-BACK)}</span>
      <span
        className="absolute -translate-x-1/2 rounded-sm bg-on-surface px-1.5 text-surface"
        style={{ left: `${((BACK + 0.5) / DAYS) * 100}%` }}
      >
        Today
      </span>
      <span className="absolute right-0">{label(DAYS - BACK)}</span>
    </div>
  );
}

const KEY = [
  { state: "asked", label: "Asked" },
  { state: "held", label: "Held" },
  { state: "booked", label: "Paid" },
  { state: "booked", label: "Back or over", over: true },
  { state: "held", label: "Late", late: true },
] as const;

export function TrackKey() {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-label-sm font-normal text-on-surface-variant">
      {KEY.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="relative h-6 w-5">
            <Bar
              style={{ left: "0", width: "100%" }}
              state={item.state}
              over={"over" in item}
              late={"late" in item}
            />
          </span>
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/**
 * One rental's own days for a dispute: the agreed days solid, late days
 * hatched red, with a cell for each day while they still fit.
 */
export function RentalDays({
  startDate,
  endDate,
  outUntil,
}: {
  startDate: string;
  endDate: string;
  /** The day the item came back, or today while it is still out. */
  outUntil: DayKey | null;
}) {
  const start = dayKey(startDate);
  const end = dayKey(endDate);
  const lateEnd = outUntil && outUntil > end ? outUntil : end;
  const first = addDays(start, -1);
  const days = daysBetween(first, lateEnd) + 2;
  return (
    <div aria-hidden="true" className="relative h-10 border-y border-outline">
      {days <= 31 && (
        <div className="absolute inset-0 flex">
          {Array.from({ length: days }, (_, i) => (
            <span key={i} className="flex-1 border-l border-outline first:border-0" />
          ))}
        </div>
      )}
      <Bar style={place(first, days, start, end)} state="booked" />
      {lateEnd > end && <Bar style={place(first, days, end, lateEnd)} state="held" late />}
    </div>
  );
}
