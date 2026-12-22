"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { requestErrorMessage } from "@/components/auth/form-errors";
import { StatusLabel } from "@/components/shared/StatusLabel";
import { Button } from "@/components/ui/button";
import { LinkButton } from "./LinkButton";
import { refreshRental, useUpdateRentalStatus, type Rental } from "@/lib/hooks/useRentals";
import { rentalStatus } from "@/lib/rentals/labels";
import type { UserAction } from "@/lib/rentals/transitions";
import { cn } from "@/lib/utils";
import { ConditionForm } from "./ConditionForm";
import { dueText } from "./due";
import { MoveDialog } from "./MoveDialog";
import { MOVES } from "./moves";
import { PayStep } from "./PayStep";
import type { Due, Turn } from "./turn";

/** The first thing on a rental: its state, whose turn it is, until when, and the next step. */
export function TurnPanel({
  rental,
  turn,
  answer,
  now,
}: {
  rental: Rental;
  turn: Turn;
  /** The other answer to a request, beside the main step. */
  answer: "DECLINED" | null;
  now: number;
}) {
  const { label, tone } = rentalStatus(turn.status);

  // A step that worked takes its button or form away, and the focus with it.
  // Then the new state gets the focus, so it is read out and in view. Someone
  // busy elsewhere on the page is left alone.
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(turn.headline);
  useEffect(() => {
    if (shown.current === turn.headline) return;
    shown.current = turn.headline;
    const { activeElement } = document;
    if (!activeElement || activeElement === document.body) heading.current?.focus();
  }, [turn.headline]);

  return (
    <section
      aria-labelledby="turn"
      className="rounded-xl border border-outline bg-surface-container-low p-4 sm:p-6"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-10">
        <div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-body-sm text-on-surface-variant">
            <StatusLabel label={label} tone={tone} />
            {turn.turn && <span>{turn.turn}</span>}
          </p>
          <h2
            id="turn"
            ref={heading}
            tabIndex={-1}
            className="mt-1.5 scroll-mt-32 text-h1 text-balance outline-none"
          >
            {turn.headline}
          </h2>
          <p className="mt-1.5 max-w-[56ch] text-pretty text-on-surface-variant">{turn.text}</p>
        </div>
        {turn.due && <Deadline due={turn.due} now={now} />}
        <div className="empty:hidden sm:col-span-2">
          <NextStep rental={rental} turn={turn} answer={answer} now={now} />
        </div>
      </div>
    </section>
  );
}

function Deadline({ due, now }: { due: Due; now: number }) {
  const { at, left, soon } = dueText(due, now);
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 border-t border-outline pt-3 sm:block sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
      <div>
        <p className="text-body-sm text-on-surface-variant">{due.label}</p>
        <p className="text-h2 tabular">{at}</p>
      </div>
      <p className={cn("text-body-sm tabular", soon ? "font-medium text-warning" : "text-on-surface-variant")}>
        {left}
      </p>
    </div>
  );
}

function NextStep({
  rental,
  turn,
  answer,
  now,
}: {
  rental: Rental;
  turn: Turn;
  answer: "DECLINED" | null;
  now: number;
}) {
  const [asking, setAsking] = useState<Exclude<UserAction, "AWAITING_PAYMENT"> | null>(null);
  const { step } = turn;
  if (!step) return null;
  if (step.kind === "pay") return <PayStep rental={rental} now={now} />;
  if (step.kind === "condition") {
    return (
      <>
        <ConditionForm rental={rental} viewer={turn.viewer} />
        {turn.viewer === "PLATFORM" && rental.status === "DISPUTED" && (
          <LinkButton href="/admin/disputes" variant="link" className="mt-3">
            Open the review
          </LinkButton>
        )}
      </>
    );
  }
  if (step.kind === "link") {
    return (
      <LinkButton href={step.href} className="w-full sm:w-auto">
        {step.label}
      </LinkButton>
    );
  }
  const { to } = step;
  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row">
        {to === "AWAITING_PAYMENT" ? (
          <ApproveButton rental={rental} />
        ) : (
          <Button onClick={() => setAsking(to)}>{MOVES[to].label}</Button>
        )}
        {answer && (
          <Button variant="outline" onClick={() => setAsking(answer)}>
            {MOVES[answer].label}
          </Button>
        )}
      </div>
      {asking && (
        <MoveDialog rental={rental} turn={turn} to={asking} onClose={() => setAsking(null)} />
      )}
    </>
  );
}

/** Approving can still be cancelled before payment, so it asks nothing first. */
export function ApproveButton({
  rental,
  size,
  variant,
}: {
  rental: Pick<Rental, "id">;
} & Pick<React.ComponentProps<typeof Button>, "size" | "variant">) {
  const queryClient = useQueryClient();
  const update = useUpdateRentalStatus();
  const { label, busy, done } = MOVES.AWAITING_PAYMENT;
  // The button is gone once it worked, so nothing here waits on it being there.
  const approve = async () => {
    try {
      await update.mutateAsync({ id: rental.id, data: { status: "AWAITING_PAYMENT" } });
      toast.success(done);
    } catch {
      // The usual reason for a refusal: the rental changed meanwhile.
      void refreshRental(queryClient, rental.id);
    }
  };
  return (
    <div className="flex flex-col">
      <Button
        size={size}
        variant={variant}
        disabled={update.isPending}
        onClick={() => void approve()}
      >
        {update.isPending ? busy : label}
      </Button>
      {update.error && (
        <p role="alert" className="mt-1.5 text-body-sm text-error">
          {requestErrorMessage(update.error)}
        </p>
      )}
    </div>
  );
}
