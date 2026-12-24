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
    title: "The owner says yes, and you pay",
    text: "They have 24 hours to answer. You then have up to 10 hours to pay through Chapa.",
  },
  {
    title: "Meet on campus",
    text: "The owner hands it over. You see each other's phone number once you have paid.",
  },
  {
    title: "Bring it back",
    text: "When you both confirm it is fine, the full deposit goes back.",
  },
] as const;

type Frame = {
  step: number;
  /** Where the "today" line stands, in days from Monday. */
  now: number;
  booking: "asked" | "held" | "booked" | "done";
  /** The renter has the camera. */
  out?: true;
  /** How long the frame stays, and how long moving into it takes. */
  hold: number;
  move?: number;
};

const FRAMES: Frame[] = [
  { step: 0, now: 0.5, booking: "asked", hold: 3000 },
  { step: 1, now: 1, booking: "held", hold: 2000 },
  { step: 1, now: 1.5, booking: "booked", hold: 2200 },
  { step: 2, now: 2.4, booking: "booked", out: true, hold: 1200 },
  { step: 2, now: 4.6, booking: "booked", out: true, hold: 2000, move: 1700 },
  { step: 3, now: 5.5, booking: "done", hold: 0 },
];
const LAST = FRAMES.length - 1;
const firstFrame = (step: number) => FRAMES.findIndex((f) => f.step === step);
const settledFrame = (step: number) => FRAMES.findLastIndex((f) => f.step === step);

const BOOKING_LABEL = {
  asked: "You asked",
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

/** One camera, the three days it is booked for, and who has it. */
export function GearBoard() {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const wide = useMedia("(min-width: 768px)");
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const started = useRef(false);

  const { step, now, booking, out, hold, move = 800 } = FRAMES[frame];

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
  const paid = FRAMES[frame].booking === "booked";
  const over = frame === LAST;

  return (
    <div ref={root} className="lg:grid lg:grid-cols-[1fr_1.35fr] lg:items-center lg:gap-x-20">
      <figure className="top-0 z-10 bg-surface-container-low max-lg:pb-6 max-md:-mx-4 max-md:border-b max-md:border-outline max-md:px-4 max-md:pt-4 lg:order-2 [@media(max-width:767px)_and_(min-height:600px)]:sticky">
        <div aria-hidden="true" className="relative overflow-hidden">
          <div className="grid grid-cols-7 text-center text-label-sm font-normal text-on-surface-variant">
            {DAYS.map((day) => (
              <span key={day} className="pb-3">
                {day}
              </span>
            ))}
          </div>

          <div className="relative h-14 border-y border-outline md:h-20">
            <span
              className="absolute inset-y-2 md:inset-y-3"
              style={{ left: `${(START / 7) * 100}%`, width: `${(LENGTH / 7) * 100}%` }}
            >
              {(["asked", "held", "booked"] as const).map((state) => (
                <span
                  key={state}
                  data-state={state}
                  className={cn(
                    "hold absolute inset-0 transition-opacity duration-500",
                    booking === state
                      ? "opacity-100"
                      : booking === "done" && state === "booked"
                        ? "opacity-35"
                        : "opacity-0",
                  )}
                />
              ))}
              <span className="absolute inset-0 flex items-center justify-center">
                <span
                  className={cn(
                    "rounded-sm px-2 py-0.5 text-label-sm whitespace-nowrap",
                    booking === "booked" ? "text-[#111]" : "bg-surface text-on-surface",
                  )}
                >
                  {BOOKING_LABEL[booking]}
                </span>
              </span>
            </span>
            {/* Today. */}
            <span
              className="absolute inset-0"
              style={{ ...glide, transform: `translateX(${(now / 7) * 100}%)` }}
            >
              <span className="absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 bg-on-surface" />
            </span>
          </div>

          {/* The camera moves from its owner to the renter's days and back. */}
          <div className="relative h-32 md:h-52">
            <span
              className="absolute inset-y-0 left-0 flex w-[42.86%] flex-col items-center justify-center"
              style={{ ...glide, transform: `translateX(${out ? (START / LENGTH) * 100 : 0}%)` }}
            >
              <Image
                src="/gear/camera.webp"
                alt=""
                width={408}
                height={341}
                sizes="180px"
                className="h-auto w-20 md:w-38"
              />
              <span className="mt-2 text-label-sm text-on-surface md:mt-3 md:text-label-md">
                {out ? "With you" : "With the owner"}
              </span>
            </span>
          </div>
        </div>

        <figcaption className="flex min-h-11 items-center justify-between gap-4 border-t border-outline pt-3 text-body-sm text-on-surface-variant">
          <span>
            {over ? "Deposit back to you: " : "UniShare holds: "}
            <span className="font-semibold tabular text-on-surface">
              {formatMoney(over ? EXAMPLE.deposit : paid ? EXAMPLE.total : 0)}
            </span>
          </span>
          {!reduced && (
            <Button
              variant="ghost"
              size="sm"
              className="max-md:hidden"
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

      <ol ref={list} className="md:max-lg:mt-10 lg:order-1">
        {STEPS.map(({ title, text }, i) => (
          <li
            key={title}
            data-step={i}
            className="max-md:flex max-md:min-h-40 max-md:items-center max-md:last:min-h-56"
          >
            <button
              type="button"
              aria-current={i === step ? "step" : undefined}
              onClick={() => goTo(i)}
              className="group flex w-full gap-5 rounded-md py-4 text-left md:py-5"
            >
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full border border-input text-label-md tabular text-on-surface-variant transition-colors group-aria-[current]:border-on-surface group-aria-[current]:bg-on-surface group-aria-[current]:text-surface"
              >
                {i + 1}
              </span>
              <span>
                <span className="block pt-1 text-h3 text-on-surface">{title}</span>
                <span className="mt-1.5 block max-w-[40ch] text-pretty text-on-surface-variant">
                  {text}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
