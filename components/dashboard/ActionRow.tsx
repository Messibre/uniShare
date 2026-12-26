"use client";

import { useState } from "react";
import Link from "next/link";
import { dueText } from "@/components/rentals/due";
import { MoveDialog } from "@/components/rentals/MoveDialog";
import { MOVES } from "@/components/rentals/moves";
import { CheckoutFallbackLink, PayFailureNotice } from "@/components/rentals/PayNotices";
import { ApproveButton } from "@/components/rentals/TurnPanel";
import { SafeImage } from "@/components/shared/SafeImage";
import { LinkButton } from "@/components/rentals/LinkButton";
import { Button } from "@/components/ui/button";
import { usePayNow } from "@/lib/hooks/usePayments";
import { useAuthStore } from "@/lib/stores/auth-store";
import { ROUTES } from "@/lib/utils/constants";
import { formatDateRange } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import type { Row } from "./needs";

/** One thing the person has to do: how long they have, what it is, and the button. */
export function ActionRow({ row, now, first }: { row: Row; now: number; first: boolean }) {
  const { rental, turn } = row;
  const due = turn.due && dueText(turn.due, now);
  const href = `/rentals/${rental.id}`;
  return (
    <li className="group relative grid grid-cols-1 gap-x-8 gap-y-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[13rem_minmax(0,1fr)_auto] lg:items-center">
      {due && (
        <p className="flex flex-wrap items-baseline gap-x-2 text-body-sm sm:col-span-2 lg:col-span-1 lg:block">
          <span className={cn("block font-medium tabular", due.soon ? "text-warning" : "text-on-surface")}>
            {due.left}
          </span>
          <span className="block text-on-surface-variant tabular">
            {turn.due!.label} {due.at.replace(/^(Today|Tomorrow)/, (d) => d.toLowerCase())}
          </span>
        </p>
      )}
      <div className="flex min-w-0 items-center gap-3">
        <span className="size-14 shrink-0 overflow-hidden rounded-md">
          <SafeImage
            sizes="56px"
            src={rental.item?.imageUrl}
            alt=""
            category={rental.item?.category}
            className="size-full object-cover"
          />
        </span>
        <div className="min-w-0">
          <h3 className="text-pretty">
            <Link
              href={href}
              // The whole row opens the rental. Its buttons sit above this.
              className="text-on-surface after:absolute after:inset-0 group-hover:underline"
            >
              {turn.headline}
            </Link>
          </h3>
          <p className="text-body-sm text-on-surface-variant">
            {rental.item?.name ?? "Item"}
            {/* A deadline counted in days is already one of the rental's own dates. */}
            {turn.due?.unit !== "day" && `, ${formatDateRange(rental.startDate, rental.endDate)}`}
          </p>
        </div>
      </div>
      <div className="relative z-10 grid sm:justify-items-end">
        <RowAction row={row} first={first} href={href} />
      </div>
    </li>
  );
}

function RowAction({ row: { rental, turn }, first, href }: { row: Row; first: boolean; href: string }) {
  const user = useAuthStore((s) => s.user);
  const [declining, setDeclining] = useState(false);
  // One orange button on the page: the most urgent row has it.
  const variant = first ? "default" : "outline";
  const { step } = turn;

  if (step?.kind === "pay" && user?.isIdVerified) return <PayAction id={rental.id} variant={variant} />;

  if (step?.kind === "move" && step.to === "AWAITING_PAYMENT") {
    return (
      <div className="flex flex-wrap items-start gap-2 max-sm:[&>*]:flex-1">
        <ApproveButton rental={rental} variant={variant} />
        <Button variant="ghost" onClick={() => setDeclining(true)}>
          {MOVES.DECLINED.label}
        </Button>
        {declining && (
          <MoveDialog
            rental={rental}
            turn={turn}
            to="DECLINED"
            onClose={() => setDeclining(false)}
          />
        )}
      </div>
    );
  }

  // The rest needs the whole rental in view: what it causes, notes, photos.
  const [label, target] =
    step?.kind === "pay"
      ? ["Get verified to pay", `${ROUTES.PROFILE}#verification`]
      : step?.kind === "condition"
        ? ["Answer", href]
        : step?.kind === "move"
          ? [MOVES[step.to].label, href]
          : ["Open", href];
  return <LinkButton href={target} variant={variant}>{label}</LinkButton>;
}

function PayAction({ id, variant }: { id: string; variant: "default" | "outline" }) {
  const { payNow, isPaying, checkoutUrl, failure } = usePayNow();
  return (
    <div className="flex flex-col gap-2 sm:max-w-xs">
      <Button variant={variant} onClick={() => payNow(id)} disabled={isPaying}>
        {isPaying ? "Opening Chapa…" : "Pay now"}
      </Button>
      {failure ? (
        <PayFailureNotice failure={failure} />
      ) : (
        checkoutUrl && <CheckoutFallbackLink href={checkoutUrl} />
      )}
    </div>
  );
}
