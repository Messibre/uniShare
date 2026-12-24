import Link from "next/link";
import { BARS, clip, position } from "@/components/rentals/days";
import { DayNames, TodayLine } from "@/components/rentals/DayTrack";
import { SafeImage } from "@/components/shared/SafeImage";
import { StatusLabel } from "@/components/shared/StatusLabel";
import { rentalStatus } from "@/lib/rentals/labels";
import { addDays, dayKey, daysBetween, todayKey } from "@/lib/utils/calendar";
import { formatDateRange, formatDay } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import { otherName, type Row } from "./needs";

/** Two weeks, starting a little before today. */
const LENGTH = 14;
const BEFORE = 2;

const percent = (days: number) => `${(days / LENGTH) * 100}%`;

/** Every open rental on the same two weeks: who has what, and when. */
export function RentalBoard({
  groups,
  now,
}: {
  groups: { title: string; rows: Row[]; empty: React.ReactNode }[];
  now: number;
}) {
  const first = addDays(todayKey(new Date(now)), -BEFORE);
  const today = position(first, now);
  return (
    <div>
      <div className="flex" aria-hidden="true">
        <div className="hidden w-72 shrink-0 md:block" />
        <div className="relative h-7 flex-1 overflow-x-clip">
          <DayNames first={first} length={LENGTH} today={today} />
          <TodayLine at={today} length={LENGTH} />
        </div>
      </div>
      {groups.map(({ title, rows, empty }) => (
        <section key={title} aria-label={title}>
          <h3 className="border-t border-outline py-3 text-label-md text-on-surface-variant">
            {title}
          </h3>
          {rows.length === 0 ? (
            <p className="border-t border-outline py-5 text-body-sm text-on-surface-variant">{empty}</p>
          ) : (
            <ul>
              {rows.map((row) => (
                <BoardRow key={row.rental.id} row={row} first={first} today={today} />
              ))}
            </ul>
          )}
        </section>
      ))}
      <div className="border-t border-outline" />
    </div>
  );
}

function BoardRow({ row, first, today }: { row: Row; first: string; today: number }) {
  const { rental, turn } = row;
  const { label, tone } = rentalStatus(turn.status);
  const bar = BARS[turn.stage];
  const part = clip(first, LENGTH, rental.startDate, rental.endDate);
  const end = daysBetween(first, dayKey(rental.endDate));
  const lateFrom = Math.max(0, end + 1);
  const showLate = turn.stage === "OVERDUE" && today > lateFrom;

  return (
    <li className="group relative border-t border-outline md:flex md:h-21 md:items-center">
      <div className="flex items-center gap-3 pt-3 md:w-72 md:shrink-0 md:pt-0 md:pr-5">
        <span className="size-13 shrink-0 overflow-hidden rounded-md">
          <SafeImage
            sizes="56px"
            src={rental.item?.imageUrl}
            alt=""
            category={rental.item?.category}
            className="size-full object-cover"
          />
        </span>
        <div className="min-w-0">
          <Link
            href={`/rentals/${rental.id}`}
            // The whole row is the link's target.
            className="block truncate text-label-md text-on-surface after:absolute after:inset-0 after:z-20 group-hover:underline"
          >
            {rental.item?.name ?? "Rental"}
          </Link>
          <p className="truncate text-label-sm font-normal text-on-surface-variant">
            {formatDateRange(rental.startDate, rental.endDate)}, {otherName(row)}
          </p>
          <StatusLabel label={label} tone={tone} className="text-label-sm" />
        </div>
      </div>
      <div aria-hidden="true" className="relative my-2 h-9 min-w-0 flex-1 overflow-x-clip md:my-0 md:h-full">
        <span className="absolute inset-0 flex max-md:hidden">
          {Array.from({ length: LENGTH }, (_, i) => (
            <span key={i} className="flex-1 border-l border-outline last:border-r" />
          ))}
        </span>
        {part && (
          <span
            className={cn("absolute inset-y-1 md:inset-y-5", !part.cutLeft && "pl-[3px]", !part.cutRight && "pr-[3px]")}
            style={{ left: percent(part.from), width: percent(part.to - part.from) }}
          >
            <span
              className={cn(
                "hold block h-full",
                part.cutLeft && "rounded-l-none border-l-0",
                part.cutRight && "rounded-r-none border-r-0",
              )}
              data-state={bar.state}
              data-tone={bar.neutral ? "neutral" : undefined}
            />
          </span>
        )}
        {showLate && (
          <span
            className="absolute inset-y-1 md:inset-y-5"
            style={{ left: percent(lateFrom), width: percent(today - lateFrom) }}
          >
            <span
              className="hold block h-full rounded-r-none border-r-0"
              data-state="held"
              style={{ "--hold": "var(--error)" } as React.CSSProperties}
            />
          </span>
        )}
        {!part && !showLate && (
          <span
            className={cn(
              "absolute inset-y-0 flex items-center text-label-sm font-normal text-on-surface-variant",
              end > 0 && "right-2",
            )}
            // What ended before the board starts is told beside today's line.
            style={end > 0 ? undefined : { left: percent(today), paddingLeft: 6 }}
          >
            <span className="bg-surface px-1.5">
              {end > 0 ? `Starts ${formatDay(rental.startDate)}` : `Ended ${formatDay(rental.endDate)}`}
            </span>
          </span>
        )}
        <TodayLine at={today} length={LENGTH} flag={false} />
      </div>
    </li>
  );
}
