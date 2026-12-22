import { cn } from "@/lib/utils";

type Limit = {
  who: string;
  hours: number;
  length: string;
  state: "asked" | "held" | "booked";
  neutral?: boolean;
  before: string;
  after: string;
};

// The lengths are in lib/rentals/transitions.ts: REQUEST_RESPONSE_MS, HOLD_MS,
// HANDOVER_OBJECTION_MS and CONDITION_WINDOW_MS.
export const LIMITS: Limit[] = [
  {
    who: "The owner answers",
    hours: 24,
    length: "24 hours",
    state: "asked",
    before: "You asked for some days. Nothing is paid yet.",
    after: "The request ends. You can ask someone else.",
  },
  {
    who: "The renter pays",
    hours: 10,
    length: "10 hours",
    state: "held",
    before: "The days are held. The time also ends on the first day, if that is sooner.",
    after: "The days are free again for other people.",
  },
  {
    who: "The renter checks the item",
    hours: 24,
    length: "24 hours",
    state: "booked",
    before: "The owner handed it over. If something was wrong, say so now.",
    after: "The handover stands and the rental goes on.",
  },
  {
    who: "Both say how it came back",
    hours: 24,
    length: "24 hours",
    state: "booked",
    neutral: true,
    before: "The item is back with its owner. Is it still in good condition?",
    after: "An admin looks at it. Silence never counts as a yes.",
  },
];

const TICKS = [0, 6, 12, 18, 24];

/** The four time limits of a rental, all drawn against the same 24 hours. */
export function TimeLimits() {
  return (
    <div>
      <div
        aria-hidden="true"
        className="hidden items-end gap-8 pb-2 text-label-sm font-normal text-on-surface-variant lg:grid lg:grid-cols-[1fr_1.7fr_1fr]"
      >
        <span className="text-label-md text-on-surface">Who, and when</span>
        <Hours />
        <span className="text-label-md text-on-surface">If the time runs out</span>
      </div>
      <ol>
        {LIMITS.map((limit) => (
          <li
            key={limit.who}
            className="grid gap-x-8 gap-y-4 border-t border-outline py-6 last:border-b lg:grid-cols-[1fr_1.7fr_1fr] lg:items-center lg:py-0"
          >
            <div className="lg:py-6">
              <h3>{limit.who}</h3>
              <p className="mt-1 text-body-sm text-pretty text-on-surface-variant">
                {limit.before}
              </p>
            </div>
            <div className="relative h-14 lg:h-32">
                <Grid />
                <span
                  className="hold absolute inset-y-1 left-0 flex items-center px-2.5 lg:inset-y-9"
                  data-state={limit.state}
                  data-tone={limit.neutral ? "neutral" : undefined}
                  style={{ width: `${(limit.hours / 24) * 100}%` }}
                >
                  <span
                    className={cn(
                      "rounded-sm px-1.5 py-0.5 text-label-md",
                      limit.state === "booked"
                        ? limit.neutral
                          ? "text-on-surface"
                          : "text-on-primary-container"
                        : "bg-surface text-on-surface",
                    )}
                  >
                    {limit.length}
                  </span>
                </span>
            </div>
            <p className="text-body-sm text-pretty text-on-surface-variant lg:py-6">
              <span className="block text-label-md text-on-surface lg:sr-only">
                If the time runs out
              </span>
              {limit.after}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Hours() {
  return (
    <span className="relative block h-4">
      {TICKS.map((hour) => (
        <span
          key={hour}
          className={cn(
            "absolute top-0 whitespace-nowrap",
            hour === 24 ? "-translate-x-full" : hour > 0 && "-translate-x-1/2",
          )}
          style={{ left: `${(hour / 24) * 100}%` }}
        >
          {hour === 24 ? "24 hours" : hour}
        </span>
      ))}
    </span>
  );
}

function Grid() {
  return (
    <span aria-hidden="true" className="absolute inset-0 flex">
      {TICKS.slice(1).map((hour) => (
        <span key={hour} className="flex-1 border-l border-outline last:border-r" />
      ))}
    </span>
  );
}
