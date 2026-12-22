"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Rental } from "@/lib/hooks/useRentals";
import type { UserAction } from "@/lib/rentals/transitions";
import { MoveDialog } from "./MoveDialog";
import { MOVES, questionFor } from "./moves";
import { ReportDialog } from "./ReportDialog";
import { reportsFor, type Report } from "./reports";
import type { Turn } from "./turn";

const WHY: Record<UserAction, string> = {
  AWAITING_PAYMENT: "",
  DECLINED: "Say no to the request",
  WITHDRAWN: "You changed your mind",
  CANCELLED: "The rental can't go ahead",
  ACTIVE: "The renter has the item",
  RETURN_PENDING: "The item is back with its owner",
};

/** Everything that isn't the next step: each with when to use it and what it causes. */
export function OtherActions({
  rental,
  turn,
  moves,
  now,
}: {
  rental: Rental;
  turn: Turn;
  moves: UserAction[];
  now: number;
}) {
  const [moving, setMoving] = useState<Exclude<UserAction, "AWAITING_PAYMENT"> | null>(null);
  const [reporting, setReporting] = useState<Report | null>(null);
  const reports = reportsFor(rental, turn, now);
  const asks = moves.filter((to) => to !== "AWAITING_PAYMENT");
  if (asks.length === 0 && reports.length === 0 && !reporting && !moving) return null;

  return (
    <section aria-labelledby="other-actions">
      <h2 id="other-actions">
        {turn.viewer === "ADMIN" ? "What you can do for them" : "If something changes"}
      </h2>
      <ul className="mt-3 divide-y divide-outline border-y border-outline">
        {reports.map((report) => (
          <ActionRow
            key={report.kind}
            title={report.problem}
            text={report.causes}
            button={report.button}
            danger={report.kind === "MISSING"}
            onClick={() => setReporting(report)}
          />
        ))}
        {asks.map((to) => {
          const { danger, body } = questionFor(to, rental, turn);
          return (
            <ActionRow
              key={to}
              title={WHY[to]}
              text={body}
              button={MOVES[to].label}
              danger={danger}
              onClick={() => setMoving(to)}
            />
          );
        })}
      </ul>
      {reporting && (
        <ReportDialog rental={rental} report={reporting} onClose={() => setReporting(null)} />
      )}
      {moving && (
        <MoveDialog rental={rental} turn={turn} to={moving} onClose={() => setMoving(null)} />
      )}
    </section>
  );
}

function ActionRow({
  title,
  text,
  button,
  danger,
  onClick,
}: {
  title: string;
  text: string;
  button: string;
  danger: boolean;
  onClick: () => void;
}) {
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
      <div>
        <h3 className="text-body-md font-medium">{title}</h3>
        <p className="mt-0.5 max-w-[60ch] text-pretty text-body-sm text-on-surface-variant">{text}</p>
      </div>
      <Button
        variant={danger ? "destructive" : "outline"}
        className="self-start sm:self-center"
        onClick={onClick}
      >
        {button}
      </Button>
    </li>
  );
}
