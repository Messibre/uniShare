"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  NO_DAYS,
  readDays,
  requestProblem,
  signInHref,
  stillFree,
  type Access,
  type Problem,
} from "@/components/items/request-days";
import { ActionBar, Price } from "@/components/items/ItemPanel";
import { Notice } from "@/components/shared/States";
import { Button, buttonVariants } from "@/components/ui/button";
import { DatePicker, type DateRange } from "@/components/ui/date-picker";
import type { Item } from "@/lib/hooks/useItems";
import { useCreateRental } from "@/lib/hooks/useRentals";
import { formatMoney, rentalPrice } from "@/lib/money";
import { addDays, dayKey, daysBetween, latestEnd, todayKey } from "@/lib/utils/calendar";
import { ROUTES } from "@/lib/utils/constants";
import { formatDay, pluralize } from "@/lib/utils/format";

/** Picking days, what they cost, and asking for them. */
export function Booking({
  item,
  access,
  onOutdated,
}: {
  item: Item;
  access: Extract<Access, "signedOut" | "unverified" | "open">;
  /** Reads the listing again after the server refused what this page showed. */
  onOutdated: () => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const createRental = useCreateRental();
  const [picked, setPicked] = useState<DateRange>(() => readDays((key) => searchParams?.get(key)));
  const [problem, setProblem] = useState<Problem | null>(null);
  const calendar = useRef<HTMLDivElement>(null);

  // B6: the first day is tomorrow at the earliest, by the date in Addis Ababa.
  const min = addDays(todayKey(), 1);
  const unavailable = item.unavailable ?? [];
  const free = stillFree(picked, min, unavailable);
  const { start, end } = free ? picked : NO_DAYS;
  const cost =
    start && end
      ? { days: daysBetween(start, end), ...rentalPrice(item, daysBetween(start, end)) }
      : null;
  const mustEndBy = start && !end ? latestEnd(start, unavailable) : null;
  const platform = item.ownerType === "PLATFORM";
  // Until the rental page replaces this one, the button stays busy.
  const sending = createRental.isPending || createRental.isSuccess;

  // Next keeps a page alive after leaving it. Coming back must not find the
  // days and the busy button of a request that was already sent.
  const { reset } = createRental;
  const sent = useRef(false);
  useEffect(
    () => () => {
      if (!sent.current) return;
      sent.current = false;
      reset();
      setPicked(NO_DAYS);
    },
    [reset],
  );

  const pick = (range: DateRange) => {
    setPicked(range);
    setProblem(null);
  };

  const goToCalendar = () => {
    calendar.current?.scrollIntoView({ block: "center" });
    calendar.current
      ?.querySelector<HTMLButtonElement>('[data-day][tabindex="0"]')
      ?.focus({ preventScroll: true });
  };

  const request = async () => {
    if (!start || !end) return;
    setProblem(null);
    try {
      const rental = await createRental.mutateAsync({
        itemId: item.id,
        startDate: new Date(start).toISOString(),
        endDate: new Date(end).toISOString(),
      });
      sent.current = true;
      // The days may have come in the address. They are spent now, so Back must not offer them.
      window.history.replaceState(null, "", window.location.pathname);
      toast.success("Request sent", {
        description: `${platform ? "UniShare" : "The owner"} has 24 hours to answer.`,
      });
      router.push(`/rentals/${rental.id}`);
    } catch (error) {
      const next = requestProblem(error);
      setProblem(next);
      if (next.outdated) onOutdated();
    }
  };

  return (
    <>
      <section aria-labelledby="pick-days">
        <Price item={item} />

        <div className="mt-6 border-t border-outline pt-6">
          <h2 id="pick-days">Pick your days</h2>
          <p role="status" className="mt-1 text-body-sm text-on-surface-variant">
            {start && end ? (
              <>
                {formatDay(start)} to {formatDay(end)}
              </>
            ) : start ? (
              <>
                From {formatDay(start)}. Now press the day you bring it back
                {mustEndBy ? `, ${formatDay(mustEndBy)} at the latest` : ""}.
              </>
            ) : free ? (
              "Press the day you pick it up, then the day you bring it back."
            ) : (
              "The days you picked are no longer free. Pick other days."
            )}
          </p>

          <div ref={calendar} className="mt-4 [&_button]:scroll-mb-32">
            <DatePicker
              mode="range"
              label="Days to rent"
              min={min}
              unavailable={unavailable}
              value={{ start, end }}
              onChange={pick}
              className="max-lg:max-w-md"
            />
          </div>
          <Legend taken={unavailable.some((range) => dayKey(range.endDate) > min)} />
        </div>

        {cost && (
          <dl className="mt-6 border-t border-outline pt-4 text-body-sm tabular">
            <CostLine
              label={`${pluralize(cost.days, "day")} x ${formatMoney(item.pricePerDay)}`}
              amount={cost.subtotal}
            />
            {cost.deposit > 0 && (
              <CostLine label="Deposit, which you get back" amount={cost.deposit} />
            )}
            <div className="mt-2 flex justify-between gap-4 border-t border-outline pt-3 text-h3">
              <dt>Total</dt>
              <dd>{formatMoney(cost.total)}</dd>
            </div>
          </dl>
        )}
        {access === "unverified" && (
          <Notice tone="warning" className="mt-6" title="Your account isn't verified yet">
            Only verified accounts can rent. Your profile shows how to get verified, and you do it
            once.
          </Notice>
        )}
      </section>

      <ActionBar
        amount={formatMoney(cost ? cost.total : item.pricePerDay)}
        note={
          cost ? `${pluralize(cost.days, "day")}${cost.deposit > 0 ? " and deposit" : ""}` : "a day"
        }
        notice={
          problem && (
            <Notice
              tone="error"
              title={problem.title}
              action={
                problem.link && (
                  <Link href={problem.link.href} className={buttonVariants({ variant: "outline" })}>
                    {problem.link.label}
                  </Link>
                )
              }
            >
              {problem.text}
            </Notice>
          )
        }
      >
        {access === "unverified" ? (
          <Link href={ROUTES.PROFILE} className={buttonVariants({ size: "lg" })}>
            Get verified
          </Link>
        ) : !cost ? (
          <Button size="lg" onClick={goToCalendar}>
            {start ? "Pick the return day" : "Pick your days"}
          </Button>
        ) : access === "signedOut" ? (
          <Link
            href={signInHref(item.id, { start, end })}
            className={buttonVariants({ size: "lg" })}
          >
            Sign in to request
          </Link>
        ) : (
          <Button size="lg" onClick={request} disabled={sending}>
            {sending ? "Sending request…" : "Request these days"}
          </Button>
        )}
      </ActionBar>

      <NextSteps platform={platform} />
    </>
  );
}

function CostLine({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex justify-between gap-4 py-1">
      <dt className="text-on-surface-variant">{label}</dt>
      <dd className="text-on-surface">{formatMoney(amount)}</dd>
    </div>
  );
}

function Legend({ taken }: { taken: boolean }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-label-sm font-normal text-on-surface-variant">
      {taken && (
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="hatch h-4 w-6 border border-outline" />
          Already booked
        </li>
      )}
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="h-4 w-6 rounded-sm bg-primary-container" />
        Your days
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="h-4 w-6 rounded-sm border border-primary-container" />
        Return day, not charged
      </li>
    </ul>
  );
}

/** The rules B1 to B3, drawn the way the days are drawn everywhere else. */
function NextSteps({ platform }: { platform: boolean }) {
  const steps = [
    {
      state: "asked",
      title: "You ask, and pay nothing",
      text: `${platform ? "UniShare" : "The owner"} has 24 hours to answer. No answer ends the request.`,
    },
    {
      state: "held",
      title: "A yes holds your days",
      text: "You then have 10 hours to pay, or until the first day if that is sooner.",
    },
    {
      state: "booked",
      title: "Paying books them",
      text: platform
        ? "You collect the item at the meeting point on the first day."
        : "You now see the owner's phone number, and meet on the first day.",
    },
  ];
  return (
    <section aria-labelledby="next-steps" className="border-t border-outline pt-6">
      <h2 id="next-steps" className="text-h3">
        What happens next
      </h2>
      <ol className="mt-4 space-y-4">
        {steps.map(({ state, title, text }) => (
          <li key={state} className="grid grid-cols-[2.5rem_1fr] gap-x-4">
            <span aria-hidden="true" className="hold mt-0.5 h-5" data-state={state} />
            <div>
              <p className="text-label-md">{title}</p>
              <p className="mt-0.5 text-body-sm text-on-surface-variant">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
