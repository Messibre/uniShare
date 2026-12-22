"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useResolveDispute, type AdminDispute } from "@/lib/hooks/useDisputes";
import { useAuthStore } from "@/lib/stores/auth-store";
import { FormField } from "@/components/shared/FormField";
import { Notice } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { addMoney, formatMoney, parseMoney } from "@/lib/money";
import { RESOLUTIONS } from "@/lib/rentals/outcomes";
import type { DisputeResolution } from "@/lib/generated/prisma";
import { ConfirmDialog, Receipt } from "./ConfirmDialog";

/** Who the owner is to a reader: the platform's items belong to UniShare. */
export function ownerName({ item, owner }: AdminDispute["rental"]) {
  return item.ownerType === "PLATFORM" ? "UniShare" : owner.fullName;
}

/** Each decision by its result, with the amount and the person it goes to. */
export function decisionWords(
  resolution: DisputeResolution,
  { rental }: AdminDispute,
): { label: string; hint: string } {
  const renter = rental.renter.fullName;
  const owner = ownerName(rental);
  const all = formatMoney(rental.deposit);
  const noDeposit = rental.deposit <= 0;
  switch (resolution) {
    case "HANDED_OVER":
      return { label: "The handover happened", hint: "The rental goes on. No money moves." };
    case "CANCELLED":
      return {
        label: "Cancel the rental",
        hint: rental.paid
          ? `${renter} gets everything back: ${formatMoney(rental.paid)}.`
          : `${renter} gets everything they paid back.`,
      };
    case "FULL_REFUND":
      return noDeposit
        ? { label: `${renter} is right`, hint: "No deposit was paid, so none moves." }
        : { label: `All of the deposit to ${renter}`, hint: `${renter} gets ${all}.` };
    case "NO_REFUND":
      return noDeposit
        ? { label: `${owner} is right`, hint: "No deposit was paid, so none moves." }
        : { label: `All of the deposit to ${owner}`, hint: `${owner} gets ${all}.` };
    case "PARTIAL_REFUND":
      return {
        label: "Split the deposit",
        hint: `You say how much of ${all} goes to ${owner}.`,
      };
  }
}

/** The same decision once it is made. */
export function decidedWords(resolution: DisputeResolution, dispute: AdminDispute) {
  const { rental } = dispute;
  const renter = rental.renter.fullName;
  const owner = ownerName(rental);
  const toOwner = dispute.depositToLender ?? 0;
  if (resolution === "HANDED_OVER") return "The handover happened, so the rental went on.";
  if (resolution === "CANCELLED") {
    return `The rental was cancelled. ${renter} gets back ${rental.paid ? formatMoney(rental.paid) : "all they paid"}.`;
  }
  if (rental.deposit <= 0) {
    return `${resolution === "FULL_REFUND" ? renter : owner} was right. There was no deposit.`;
  }
  if (resolution === "PARTIAL_REFUND") {
    const toRenter = addMoney(rental.deposit, -toOwner);
    return `The deposit was split: ${formatMoney(toRenter)} to ${renter}, ${formatMoney(toOwner)} to ${owner}.`;
  }
  const all = formatMoney(rental.deposit);
  return `All of the deposit, ${all}, went to ${resolution === "FULL_REFUND" ? renter : owner}.`;
}

type Draft = { resolution: DisputeResolution; toOwner: number | null; reason: string };
type Errors = { resolution?: string; amount?: string; reason?: string };

/** Everything the decision does, before it is sent. */
function consequences(dispute: AdminDispute, draft: Draft) {
  const { rental } = dispute;
  const renter = rental.renter.fullName;
  const owner = ownerName(rental);
  const { deposit, paid } = rental;
  if (draft.resolution === "HANDED_OVER") {
    return { lines: [], after: ["The rental goes on, and the item is with the renter."] };
  }
  if (draft.resolution === "CANCELLED") {
    return {
      lines: [
        { label: `Back to ${renter}`, value: paid ? formatMoney(paid) : "All they paid", strong: true },
        { label: `To ${owner}`, value: formatMoney(0) },
      ],
      after: ["The rental is cancelled.", "The refund joins the money to send."],
    };
  }
  const toOwner = draft.toOwner ?? (draft.resolution === "NO_REFUND" ? deposit : 0);
  return {
    lines: [
      { label: "Deposit", value: formatMoney(deposit) },
      { label: `To ${renter}`, value: formatMoney(addMoney(deposit, -toOwner)), strong: true },
      { label: `To ${owner}`, value: formatMoney(toOwner), strong: true },
    ],
    after: [
      "The rental closes, and its rent is settled as usual.",
      ...(dispute.kind === "MISSING_ITEM" ? ["The listing is taken off the site."] : []),
    ],
  };
}

export function DisputeDecision({
  dispute,
  readOnly,
  focusAfter,
}: {
  dispute: AdminDispute;
  readOnly: boolean;
  focusAfter: () => HTMLElement | null;
}) {
  const { rental } = dispute;
  const me = useAuthStore((state) => state.user?.id);
  const [resolution, setResolution] = useState<DisputeResolution | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [draft, setDraft] = useState<Draft | null>(null);
  const resolve = useResolveDispute();
  const form = useRef<HTMLFormElement>(null);
  const id = useId();

  // The server refuses an admin who rents or owns this one.
  const isParty =
    me === rental.renterId || (me === rental.ownerId && rental.item.ownerType !== "PLATFORM");
  if (isParty) {
    return (
      <Notice title="Another admin must decide">
        You are the {me === rental.renterId ? "renter" : "owner"} in this rental.
      </Notice>
    );
  }

  const owner = ownerName(rental);
  const choices = RESOLUTIONS[dispute.kind].filter(
    (choice) => choice !== "PARTIAL_REFUND" || rental.deposit > 0,
  );
  const part = parseMoney(amount);
  const splits = part !== null && part > 0 && part < rental.deposit;

  const review = (event: React.FormEvent) => {
    event.preventDefault();
    const next: Errors = {};
    if (!resolution) next.resolution = "Choose a decision.";
    if (resolution === "PARTIAL_REFUND" && !splits) {
      next.amount = `Use an amount between 0 and ${formatMoney(rental.deposit)}.`;
    }
    if (!reason.trim()) next.reason = "Give a reason.";
    setErrors(next);
    if (next.resolution) form.current?.querySelector<HTMLElement>("input[type=radio]")?.focus();
    else if (next.amount) document.getElementById(`${id}-amount`)?.focus();
    else if (next.reason) document.getElementById(`${id}-reason`)?.focus();
    else {
      setDraft({
        resolution: resolution!,
        toOwner: resolution === "PARTIAL_REFUND" ? part : null,
        reason: reason.trim(),
      });
    }
  };

  return (
    <form ref={form} onSubmit={review} noValidate className="space-y-5">
      <fieldset
        disabled={readOnly}
        aria-describedby={errors.resolution ? `${id}-choice-error` : undefined}
      >
        <legend className="mb-3 text-h3 text-on-surface">Your decision</legend>
        <div className="divide-y divide-outline border-y border-outline">
          {choices.map((choice) => {
            const { label, hint } = decisionWords(choice, dispute);
            return (
              <div key={choice}>
                <label className="flex cursor-pointer items-start gap-3 py-3 has-disabled:cursor-not-allowed">
                  <input
                    type="radio"
                    name={`${id}-resolution`}
                    value={choice}
                    checked={resolution === choice}
                    aria-labelledby={`${id}-${choice}-label`}
                    aria-describedby={`${id}-${choice}`}
                    onChange={() => {
                      setResolution(choice);
                      setErrors((e) => ({ ...e, resolution: undefined }));
                    }}
                    className="mt-1 size-4 shrink-0 accent-on-surface"
                  />
                  <span className="min-w-0 break-words">
                    <span
                      id={`${id}-${choice}-label`}
                      className="block text-body-sm font-medium text-on-surface"
                    >
                      {label}
                    </span>
                    <span
                      id={`${id}-${choice}`}
                      className="block text-body-sm text-on-surface-variant"
                    >
                      {hint}
                    </span>
                  </span>
                </label>
                {choice === "PARTIAL_REFUND" && resolution === choice && (
                  <FormField
                    id={`${id}-amount`}
                    label={`To ${owner}, in ETB`}
                    error={errors.amount}
                    hint={
                      <span aria-live="polite">
                        {splits
                          ? `${rental.renter.fullName} gets the other ${formatMoney(addMoney(rental.deposit, -part))}.`
                          : `The deposit is ${formatMoney(rental.deposit)}.`}
                      </span>
                    }
                    className="pb-4 pl-7"
                  >
                    {(control) => (
                      <Input
                        {...control}
                        inputMode="decimal"
                        autoComplete="off"
                        value={amount}
                        onChange={(e) => {
                          setAmount(e.target.value);
                          setErrors((prev) => ({ ...prev, amount: undefined }));
                        }}
                      />
                    )}
                  </FormField>
                )}
              </div>
            );
          })}
        </div>
        {errors.resolution && (
          <p id={`${id}-choice-error`} role="alert" className="mt-1.5 text-body-sm text-error">
            {errors.resolution}
          </p>
        )}
      </fieldset>

      <FormField
        id={`${id}-reason`}
        label="Reason"
        hint="The renter and the owner both read it."
        error={errors.reason}
      >
        {(control) => (
          <Textarea
            {...control}
            value={reason}
            maxLength={1000}
            disabled={readOnly}
            onChange={(e) => {
              setReason(e.target.value);
              setErrors((prev) => ({ ...prev, reason: undefined }));
            }}
          />
        )}
      </FormField>

      <Button type="submit" variant="ink" disabled={readOnly} className="max-sm:w-full">
        Review decision
      </Button>

      <ConfirmDialog subject={draft} onClose={() => setDraft(null)} focusAfter={focusAfter}>
        {(final) => {
          const { lines, after } = consequences(dispute, final);
          return {
            title: `${decisionWords(final.resolution, dispute).label}?`,
            description: `${rental.item.name}. The decision is final.`,
            children: (
              <div className="space-y-3 text-body-sm">
                {lines.length > 0 && <Receipt lines={lines} />}
                {after.map((line) => (
                  <p key={line}>{line}</p>
                ))}
                <p className="break-words text-on-surface-variant">Your reason: {final.reason}</p>
              </div>
            ),
            confirm: "Decide",
            saving: "Saving…",
            onConfirm: async () => {
              await resolve.mutateAsync({
                id: dispute.id,
                data: {
                  resolution: final.resolution,
                  reason: final.reason,
                  depositToLender:
                    final.toOwner === null ? undefined : final.toOwner.toFixed(2),
                },
              });
              toast.success(`The dispute about ${rental.item.name} is decided`);
            },
          };
        }}
      </ConfirmDialog>
    </form>
  );
}
