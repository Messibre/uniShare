"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { EXAMPLE } from "./example";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const START = 2;
const LENGTH = EXAMPLE.days;

const STEPS = [
  {
    title: "Ask for the days",
    text: "Pick a first day and a return day. You pay nothing yet.",
  },
  {
    title: "The owner says yes",
    text: "They have 24 hours to answer. A yes holds the days for you.",
  },
  {
    title: "Pay through Chapa",
    text: "You have 10 hours, or until the first day if that is sooner.",
  },
  {
    title: "Meet on campus",
    text: "You now see each other's phone number. The owner hands it over.",
  },
  {
    title: "Bring it back",
    text: "Meet again on the return day. That day isn't charged.",
  },
  {
    title: "Get the deposit back",
    text: "You both confirm the item is fine. The full deposit goes back.",
  },
] as const;

type Frame = {
  step: number;
  /** Where the "today" line stands, in days from Monday. */
  now: number;
  booking: "asked" | "held" | "booked" | "done";
  /** The day the camera stands on, or null when it is on its owner's shelf. */
  camera: number | null;
  /** How long the frame stays, and how long moving into it takes. */
  hold: number;
  move?: number;
};

const FRAMES: Frame[] = [
  { step: 0, now: 0.35, booking: "asked", camera: null, hold: 2400 },
  { step: 1, now: 0.8, booking: "held", camera: null, hold: 2400 },
  { step: 2, now: 1.4, booking: "booked", camera: null, hold: 2400 },
  { step: 3, now: 2.35, booking: "booked", camera: 2, hold: 1000 },
  { step: 3, now: 4.4, booking: "booked", camera: 3.6, hold: 2000, move: 1700 },
  { step: 4, now: 5.35, booking: "booked", camera: 3.6, hold: 700 },
  { step: 4, now: 5.6, booking: "done", camera: null, hold: 1700 },
  { step: 5, now: 6.4, booking: "done", camera: null, hold: 0 },
];
const LAST = FRAMES.length - 1;
const firstFrame = (step: number) => FRAMES.findIndex((f) => f.step === step);
const settledFrame = (step: number) => FRAMES.findLastIndex((f) => f.step === step);

const BOOKING_LABEL = {
  asked: "Asked",
  held: "Held for you",
  booked: "Booked",
  done: "Returned",
} as const;

function useMedia(query: string) {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Three things on their owners' shelves, and the week they are booked for. */
export function GearBoard() {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const wide = useMedia("(min-width: 768px)");
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const started = useRef(false);

  const { step, now, booking, camera, hold, move = 800 } = FRAMES[frame];

  // A step can have two frames: it always runs to its own end, and on to the
  // next step only while the story is playing.
  useEffect(() => {
    if (reduced || frame === LAST) return;
    if (!playing && FRAMES[frame + 1].step !== step) return;
    const timer = setTimeout(() => {
      setFrame(frame + 1);
      if (frame + 1 === LAST) setPlaying(false);
    }, hold);
    return () => clearTimeout(timer);
  }, [frame, hold, playing, reduced, step]);

  const goTo = (next: number) => {
    started.current = true;
    setPlaying(false);
    setFrame(reduced ? settledFrame(next) : firstFrame(next));
  };

  // Wide screens show the board and all six steps together, so the story
  // plays once by itself. It never starts for people who ask for less motion.
  useEffect(() => {
    if (!wide || reduced || !root.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || started.current) return;
        started.current = true;
        setPlaying(true);
      },
      { threshold: 0.6 },
    );
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [wide, reduced]);

  // On phones the board stays at the top while the steps scroll past it, and
  // the step in the middle of the screen is the one it shows.
  useEffect(() => {
    if (wide || !list.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.find((e) => e.isIntersecting);
        if (!entry) return;
        const next = Number((entry.target as HTMLElement).dataset.step);
        setFrame((current) =>
          FRAMES[current].step === next
            ? current
            : reduced
              ? settledFrame(next)
              : firstFrame(next),
        );
      },
      { rootMargin: "-58% 0px -34% 0px" },
    );
    for (const item of list.current.children) observer.observe(item);
    return () => observer.disconnect();
  }, [wide, reduced]);

  const glide = {
    transitionProperty: "transform",
    transitionDuration: `${move}ms`,
    transitionTimingFunction: "cubic-bezier(0.45, 0, 0.15, 1)",
  };
  const paid = frame >= firstFrame(2);
  const over = frame === LAST;
  const caption = `An example week. The camera is ${formatMoney(EXAMPLE.pricePerDay)} a day, with a ${formatMoney(EXAMPLE.deposit)} deposit.`;

  return (
    <div ref={root}>
      <p className="mb-2 text-body-sm text-on-surface-variant md:hidden">{caption}</p>
      <figure className="top-0 z-10 overflow-x-clip bg-surface pt-2 max-md:border-b max-md:border-outline max-md:pb-3 [@media(max-width:767px)_and_(min-height:600px)]:sticky">
        <div
          aria-hidden="true"
          className="relative [--shelf:4.75rem] sm:[--shelf:15rem] lg:[--shelf:17rem]"
        >
          {/* The days, behind every row. */}
          <div className="absolute inset-y-0 right-0 left-[var(--shelf)] flex">
            {DAYS.map((day, i) => (
              <span
                key={day}
                className="flex-1 border-l border-outline pt-1 pl-1.5 text-label-sm font-normal text-on-surface-variant last:border-r sm:pl-2"
              >
                {/* The "Today" flag would cover it. */}
                <span
                  className={cn(
                    "transition-opacity duration-300",
                    now > i - 0.45 && now < i + 1.3 && "opacity-0",
                  )}
                >
                  {day}
                </span>
              </span>
            ))}
          </div>

          <div className="relative pt-7">
            <Row
              image="/gear/camera.webp"
              name="Mirrorless camera"
              place="AAU Arat Kilo"
              away={camera !== null}
            >
              <Bar start={START} length={LENGTH}>
                {(["asked", "held", "booked"] as const).map((state) => (
                  <span
                    key={state}
                    data-state={state}
                    className={cn(
                      "hold absolute inset-0 transition-opacity duration-500",
                      booking === state || (state === "booked" && booking === "done")
                        ? booking === "done"
                          ? "opacity-35"
                          : "opacity-100"
                        : "opacity-0",
                    )}
                  />
                ))}
                <span
                  className={cn(
                    "absolute top-1/2 left-2 -translate-y-1/2 rounded-sm px-1.5 py-0.5 text-label-sm font-medium whitespace-nowrap transition-opacity duration-300",
                    booking === "booked" ? "text-[#111]" : "bg-surface text-on-surface",
                    camera !== null && "opacity-0",
                  )}
                >
                  {BOOKING_LABEL[booking]}
                </span>
              </Bar>
              {/* The same width as the week, so 1/7 of it is one day. */}
              <span
                className="absolute inset-y-0 left-0 w-full"
                style={{
                  ...glide,
                  transform:
                    camera === null
                      ? "translateX(calc(var(--shelf) * -1))"
                      : `translateX(${(camera / DAYS.length) * 100}%)`,
                }}
              >
                <Image
                  src="/gear/camera.webp"
                  alt=""
                  width={408}
                  height={341}
                  priority
                  sizes="88px"
                  className={cn(
                    "absolute top-1/2 left-1 h-auto w-12 -translate-y-1/2 transition-transform duration-700 sm:left-2 sm:w-18",
                    camera !== null && "scale-110 sm:scale-120",
                  )}
                />
              </span>
            </Row>
            <Row image="/gear/calculator.webp" name="Graphing calculator" place="Kotebe">
              <Bar start={0} length={2} other />
              <Bar start={4} length={3} other />
            </Row>
            <Row image="/gear/headphones.webp" name="Studio headphones" place="AASTU">
              <Bar start={1} length={4} other />
            </Row>

            <div className="flex h-14 items-center border-t border-outline sm:h-16">
              <p className="w-[var(--shelf)] shrink-0 leading-tight text-on-surface-variant">
                <span className="block text-label-sm font-normal sm:text-body-sm">
                  <span className="sm:hidden">{over ? "Back" : "Held"}</span>
                  <span className="hidden sm:inline">
                    {over ? "Back to the renter" : "Held by UniShare"}
                  </span>
                </span>
                <span className="block text-label-sm font-semibold tabular text-on-surface sm:text-label-md">
                  {formatMoney(over ? EXAMPLE.deposit : paid ? EXAMPLE.total : 0)}
                </span>
              </p>
              <div className="relative h-full flex-1">
                <span
                  className="absolute top-1/2 left-[20%] h-2 w-[71.5%] origin-left rounded-full bg-on-surface"
                  style={{
                    ...glide,
                    transitionProperty: "transform, opacity",
                    transform: `translateY(-50%) scaleX(${paid ? Math.max(0.01, (now - 1.4) / 5) : 0})`,
                    opacity: over ? 0.15 : 1,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Today. */}
          <div className="pointer-events-none absolute inset-y-0 right-0 left-[var(--shelf)]">
            <span
              className="absolute inset-y-0 left-0 w-full"
              style={{ ...glide, transform: `translateX(${(now / DAYS.length) * 100}%)` }}
            >
              <span className="absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 bg-on-surface" />
              <span className="absolute top-0 left-0 -translate-x-1/2 rounded-sm bg-on-surface px-1.5 py-0.5 text-label-sm text-surface">
                Today
              </span>
            </span>
          </div>
        </div>
        <figcaption className="mt-2 flex min-h-11 items-center justify-between gap-4 border-t border-outline pt-2 text-body-sm text-on-surface-variant max-md:hidden">
          <span>{caption}</span>
          {!reduced && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                started.current = true;
                if (frame === LAST) setFrame(0);
                setPlaying(!playing);
              }}
            >
              {playing ? <Pause /> : frame === LAST ? <RotateCcw /> : <Play />}
              {playing ? "Pause" : frame === LAST ? "Play again" : "Play"}
            </Button>
          )}
        </figcaption>
      </figure>

      <h2 className="sr-only">How a rental works</h2>
      <ol ref={list} className="md:mt-4 md:grid md:grid-cols-3 md:gap-x-5 md:gap-y-4 lg:grid-cols-6">
        {STEPS.map(({ title, text }, i) => (
          <li
            key={title}
            data-step={i}
            className="max-md:flex max-md:min-h-28 max-md:items-center max-md:border-b max-md:border-outline max-md:last:min-h-48 max-md:last:border-0"
          >
            <button
              type="button"
              aria-current={i === step ? "step" : undefined}
              onClick={() => goTo(i)}
              className="group flex w-full flex-col justify-start rounded-sm py-3 text-left md:h-full md:border-t-2 md:border-outline md:transition-colors md:hover:border-input md:aria-[current]:border-on-surface"
            >
              <span className="block text-h3 text-on-surface-variant transition-colors group-hover:text-on-surface group-aria-[current]:text-on-surface">
                {title}
              </span>
              <span className="mt-1 block max-w-[40ch] text-body-sm text-on-surface-variant">
                {text}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Row({
  image,
  name,
  place,
  away,
  children,
}: {
  image: string;
  name: string;
  place: string;
  away?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-17 items-center border-t border-outline sm:h-24">
      <div className="flex w-[var(--shelf)] shrink-0 items-center gap-3">
        <span className="relative flex h-13 w-14 items-center justify-center rounded-md bg-[#ebe7df] sm:h-19 sm:w-22">
          <Image
            src={image}
            alt=""
            width={390}
            height={232}
            sizes="88px"
            className={cn(
              "h-auto w-12 sm:w-18",
              // The camera's own row draws it on the moving layer instead.
              away !== undefined && "opacity-0",
            )}
          />
        </span>
        <span className="hidden min-w-0 sm:block">
          <span className="block truncate text-label-md text-on-surface">{name}</span>
          <span className="block truncate text-body-sm text-on-surface-variant">{place}</span>
        </span>
      </div>
      <div className="relative h-full flex-1">{children}</div>
    </div>
  );
}

function Bar({
  start,
  length,
  other,
  children,
}: {
  start: number;
  length: number;
  other?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "absolute inset-y-3 sm:inset-y-5",
        other && "hold",
      )}
      data-state={other ? "booked" : undefined}
      data-tone={other ? "neutral" : undefined}
      style={{
        left: `calc(${(start / DAYS.length) * 100}% + 3px)`,
        width: `calc(${(length / DAYS.length) * 100}% - 6px)`,
      }}
    >
      {other ? (
        <span className="absolute top-1/2 left-2 hidden -translate-y-1/2 px-1.5 text-label-sm font-normal text-on-surface-variant sm:block">
          Booked
        </span>
      ) : (
        children
      )}
    </span>
  );
}
