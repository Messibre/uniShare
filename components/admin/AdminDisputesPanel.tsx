"use client";

import { useState } from "react";
import Link from "next/link";
import { Scale } from "lucide-react";
import { toast } from "sonner";
import { useAdminReadOnly } from "@/lib/hooks/useAdmin";
import { useAdminDisputes, useResolveDispute, type AdminDispute } from "@/lib/hooks/useDisputes";
import { DISPUTE_TITLES, RESOLUTIONS, RESOLUTION_LABELS } from "@/lib/rentals/outcomes";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { DisputeResolution } from "@/lib/generated/prisma";

function openedBy(d: AdminDispute) {
  if (!d.openedById) return "the system (no answer in time)";
  if (d.openedById === d.rental.renterId) return `the renter, ${d.rental.renter.fullName}`;
  if (d.openedById === d.rental.ownerId) return `the owner, ${d.rental.owner.fullName}`;
  return "an admin";
}

function Condition({
  side,
  verdict,
  note,
  photoUrl,
}: {
  side: string;
  verdict: "OK" | "PROBLEM" | null;
  note: string | null;
  photoUrl: string | null;
}) {
  return (
    <p className="text-body-sm text-on-surface-variant">
      <span className="font-medium text-on-surface">{side}:</span>{" "}
      {verdict === null ? "no answer" : verdict === "OK" ? "OK" : "problem"}
      {note && ` · ${note}`}
      {photoUrl && (
        <>
          {" · "}
          <a href={photoUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
            photo
          </a>
        </>
      )}
    </p>
  );
}

function ResolveForm({ dispute, readOnly }: { dispute: AdminDispute; readOnly: boolean }) {
  const choices = RESOLUTIONS[dispute.kind];
  const [resolution, setResolution] = useState<DisputeResolution>(choices[0]);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const resolve = useResolveDispute();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await resolve.mutateAsync({
        id: dispute.id,
        data: {
          resolution,
          reason,
          depositToLender: resolution === "PARTIAL_REFUND" ? amount : undefined,
        },
      });
      toast.success("Dispute decided");
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Could not decide the dispute");
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3 border-t border-outline/60 pt-3">
      <fieldset className="space-y-1.5" disabled={readOnly || resolve.isPending}>
        <legend className="text-label-sm text-on-surface-variant">Decision</legend>
        {choices.map((choice) => (
          <label key={choice} className="flex items-center gap-2 text-body-sm text-on-surface">
            <input
              type="radio"
              name={`resolution-${dispute.id}`}
              value={choice}
              checked={resolution === choice}
              onChange={() => setResolution(choice)}
            />
            {RESOLUTION_LABELS[choice]}
          </label>
        ))}
      </fieldset>
      {resolution === "PARTIAL_REFUND" && (
        <div className="space-y-1">
          <Label htmlFor={`amount-${dispute.id}`}>
            To the lender, in ETB (deposit {formatMoney(dispute.rental.deposit)})
          </Label>
          <Input
            id={`amount-${dispute.id}`}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            disabled={readOnly}
            required
          />
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor={`reason-${dispute.id}`}>Reason (both sides see it)</Label>
        <Textarea
          id={`reason-${dispute.id}`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={readOnly}
          required
        />
      </div>
      <Button type="submit" disabled={readOnly || resolve.isPending || !reason.trim()}>
        {resolve.isPending ? "Saving..." : "Decide"}
      </Button>
    </form>
  );
}

function DisputeCard({ dispute, readOnly }: { dispute: AdminDispute; readOnly: boolean }) {
  const { rental } = dispute;
  return (
    <li className="space-y-3 rounded-xl border border-outline-variant bg-surface p-5 shadow-[var(--shadow-level-1)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-body-lg font-semibold text-on-surface">
          {DISPUTE_TITLES[dispute.kind]} ·{" "}
          <Link href={`/rentals/${rental.id}`} className="hover:text-primary hover:underline">
            {rental.item.name}
          </Link>
        </h3>
        <Badge variant="outline">{rental.status}</Badge>
      </div>
      <p className="text-body-sm text-on-surface-variant">
        Opened {formatDateTime(dispute.createdAt)} by {openedBy(dispute)}: {dispute.notes}
      </p>
      <div className="grid gap-1 text-body-sm text-on-surface-variant sm:grid-cols-2">
        <p>
          Renter: {rental.renter.fullName} · {rental.renter.email}
          {rental.renter.phone && ` · ${rental.renter.phone}`}
        </p>
        <p>
          Owner: {rental.owner.fullName} · {rental.owner.email}
          {rental.owner.phone && ` · ${rental.owner.phone}`}
          {rental.item.ownerType === "PLATFORM" && " (platform item)"}
        </p>
        <p>
          {formatDate(rental.startDate)} → {formatDate(rental.endDate)}
        </p>
        <p>Deposit paid: {formatMoney(rental.deposit)}</p>
        <p>Handover: {rental.handoverAt ? formatDateTime(rental.handoverAt) : "not confirmed"}</p>
        <p>Returned: {rental.returnedAt ? formatDateTime(rental.returnedAt) : "not recorded"}</p>
      </div>
      {rental.returnedAt && (
        <div className="space-y-0.5">
          <Condition
            side="Renter"
            verdict={rental.renterCondition}
            note={rental.renterConditionNote}
            photoUrl={rental.renterConditionPhotoUrl}
          />
          <Condition
            side="Owner"
            verdict={rental.ownerCondition}
            note={rental.ownerConditionNote}
            photoUrl={rental.ownerConditionPhotoUrl}
          />
        </div>
      )}
      {dispute.status === "OPEN" ? (
        <ResolveForm dispute={dispute} readOnly={readOnly} />
      ) : (
        <p className="border-t border-outline/60 pt-3 text-body-sm text-on-surface">
          Decided {dispute.resolvedAt && formatDateTime(dispute.resolvedAt)}:{" "}
          {dispute.resolution && RESOLUTION_LABELS[dispute.resolution]}
          {dispute.depositToLender !== null && ` (${formatMoney(dispute.depositToLender)} to the lender)`}.{" "}
          {dispute.reason}
        </p>
      )}
    </li>
  );
}

/** Disputes for admins to decide (H5, H6, C4), and the ones already decided. */
export function AdminDisputesPanel() {
  const [status, setStatus] = useState<"OPEN" | "RESOLVED">("OPEN");
  const { data: disputes, isLoading } = useAdminDisputes(status);
  const readOnly = useAdminReadOnly();

  return (
    <div className="space-y-4">
      <Tabs value={status} onValueChange={(v) => setStatus(v as "OPEN" | "RESOLVED")}>
        <TabsList className="bg-surface-container-low">
          <TabsTrigger value="OPEN">Open</TabsTrigger>
          <TabsTrigger value="RESOLVED">Decided</TabsTrigger>
        </TabsList>
      </Tabs>

      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : !disputes || disputes.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-outline-variant bg-surface-container-low py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
            <Scale className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-body-md text-on-surface-variant">
            {status === "OPEN" ? "No disputes waiting for a decision." : "No decided disputes yet."}
          </p>
        </div>
      ) : (
        <ul className="space-y-4">
          {disputes.map((d) => (
            <DisputeCard key={d.id} dispute={d} readOnly={readOnly} />
          ))}
        </ul>
      )}
    </div>
  );
}
