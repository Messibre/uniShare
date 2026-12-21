"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRentalReport, type Rental, type RentalReport } from "@/lib/hooks/useRentals";
import {
  canObjectToHandover,
  conditionDueBy,
  hasStarted,
  HANDOVER_OBJECTION_MS,
  owesCondition,
  type Actor,
} from "@/lib/rentals/transitions";
import { DISPUTE_TITLES, RESOLUTION_LABELS } from "@/lib/rentals/outcomes";
import type { DisputeResolution } from "@/lib/generated/prisma";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/shared/ImageUpload";

type Form = "objection" | "noShow" | "missing";

const VERDICT = { OK: "OK", PROBLEM: "problem" } as const;

function depositLine(rental: Rental) {
  switch (rental.depositOutcome) {
    case "FULL_REFUND":
      return "The whole deposit is refunded to the renter.";
    case "PARTIAL_REFUND":
      return `${formatMoney(rental.depositToLender ?? 0)} of the deposit goes to the owner; the rest is refunded to the renter.`;
    case "NO_REFUND":
      return "The whole deposit goes to the owner.";
    default:
      return null;
  }
}

/**
 * After payment: report a no-show, object to the handover, report an item
 * not returned, confirm the returned item's condition, and see what an admin
 * decided. Only what the signed-in side may do right now is offered.
 */
export function RentalReportPanel({ rental, actor }: { rental: Rental; actor: Actor | null }) {
  const report = useRentalReport();
  const [open, setOpen] = useState<Form | null>(null);
  const [note, setNote] = useState("");
  const [newStart, setNewStart] = useState("");
  const [verdict, setVerdict] = useState<"OK" | "PROBLEM">("OK");
  const [photoUrl, setPhotoUrl] = useState("");

  // Read once per mount; the server checks every deadline again.
  const [now] = useState(Date.now);
  const party = actor === "RENTER" || actor === "OWNER";
  const canObject = actor === "RENTER" && canObjectToHandover(rental, now);
  const canReportNoShow = party && rental.status === "CONFIRMED" && hasStarted(rental, now);
  const canReportMissing = actor === "OWNER" && rental.status === "OVERDUE";
  const owes = owesCondition(rental, actor, now);
  const openDispute = rental.disputes?.find((d) => d.status === "OPEN");
  const decided = rental.disputes?.filter((d) => d.status === "RESOLVED") ?? [];
  const deposit = depositLine(rental);

  const canReport = canObject || canReportNoShow || canReportMissing;
  const hasNews = !!rental.returnedAt || !!openDispute || decided.length > 0;
  if (!canReport && !owes && !hasNews) return null;

  const toggle = (form: Form) => {
    setOpen(open === form ? null : form);
    setNote("");
  };

  const send = async (body: RentalReport, done: string) => {
    try {
      await report.mutateAsync({ id: rental.id, report: body });
      toast.success(done);
      setOpen(null);
      setNote("");
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "Could not send. Please try again.");
    }
  };

  const optionalNote = note.trim() || undefined;

  return (
    <div className="space-y-3 border-t border-outline/60 pt-4 text-body-sm">
      {rental.returnedAt && (
        <p className="text-on-surface-variant">
          Condition after return: renter{" "}
          {rental.renterCondition ? VERDICT[rental.renterCondition] : "not answered"}, owner{" "}
          {rental.ownerCondition ? VERDICT[rental.ownerCondition] : "not answered"}.
        </p>
      )}
      {openDispute && (
        <p className="text-warning">
          An admin is reviewing this rental ({DISPUTE_TITLES[openDispute.kind].toLowerCase()}):{" "}
          {openDispute.notes}
        </p>
      )}
      {decided.map((d) => (
        <p key={d.id} className="text-on-surface">
          Admin decision on the {DISPUTE_TITLES[d.kind].toLowerCase()}:{" "}
          {d.resolution && RESOLUTION_LABELS[d.resolution as DisputeResolution]}. {d.reason}
        </p>
      ))}
      {deposit && <p className="font-medium text-on-surface">{deposit}</p>}

      {owes && rental.returnedAt && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(
              { type: "CONDITION", verdict, note: optionalNote, photoUrl: photoUrl || undefined },
              "Condition confirmed",
            );
          }}
        >
          <fieldset className="space-y-1">
            <legend className="font-medium text-on-surface">
              How was the item when it came back? Answer by{" "}
              {formatDateTime(conditionDueBy(rental.returnedAt))}, or an admin will review it.
            </legend>
            <label className="flex items-center gap-2 text-on-surface">
              <input type="radio" name="verdict" checked={verdict === "OK"} onChange={() => setVerdict("OK")} />
              OK, as agreed
            </label>
            <label className="flex items-center gap-2 text-on-surface">
              <input
                type="radio"
                name="verdict"
                checked={verdict === "PROBLEM"}
                onChange={() => setVerdict("PROBLEM")}
              />
              There is a problem
            </label>
          </fieldset>
          {verdict === "PROBLEM" && (
            <div className="space-y-1">
              <Label htmlFor="condition-note">What is wrong?</Label>
              <Textarea id="condition-note" value={note} onChange={(e) => setNote(e.target.value)} required />
            </div>
          )}
          <ImageUpload value={photoUrl} onChange={setPhotoUrl} disabled={report.isPending} />
          <Button type="submit" disabled={report.isPending}>
            Confirm condition
          </Button>
        </form>
      )}

      {canReport && (
        <div className="flex flex-wrap gap-3">
          {canObject && (
            <Button variant="outline" onClick={() => toggle("objection")}>
              Object to the handover
            </Button>
          )}
          {canReportNoShow && (
            <Button variant="outline" onClick={() => toggle("noShow")}>
              Report no-show
            </Button>
          )}
          {canReportMissing && (
            <Button variant="outline" onClick={() => toggle("missing")}>
              Report item not returned
            </Button>
          )}
        </div>
      )}

      {open === "objection" && rental.handoverAt && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send({ type: "HANDOVER_OBJECTION", note }, "Objection sent to an admin");
          }}
        >
          <p className="text-on-surface-variant">
            Open until{" "}
            {formatDateTime(new Date(new Date(rental.handoverAt).getTime() + HANDOVER_OBJECTION_MS))}. An
            admin decides whether the rental goes on or is cancelled with a full refund.
          </p>
          <Label htmlFor="objection-note">What went wrong?</Label>
          <Textarea id="objection-note" value={note} onChange={(e) => setNote(e.target.value)} required />
          <Button type="submit" disabled={report.isPending || !note.trim()}>
            Send objection
          </Button>
        </form>
      )}

      {open === "noShow" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(
              rental.rescheduledAt
                ? { type: "NO_SHOW", note: optionalNote }
                : { type: "NO_SHOW", newStartDate: `${newStart}T00:00:00.000Z`, note: optionalNote },
              rental.rescheduledAt ? "Sent to an admin" : "Rescheduled",
            );
          }}
        >
          {rental.rescheduledAt ? (
            <p className="text-on-surface-variant">
              This booking was already rescheduled once. A second no-show goes to an admin. Nothing is
              charged or kept automatically.
            </p>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="new-start">New start date (same number of days)</Label>
              <Input
                id="new-start"
                type="date"
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
                required
              />
            </div>
          )}
          <Label htmlFor="no-show-note">Note (optional)</Label>
          <Textarea id="no-show-note" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button type="submit" disabled={report.isPending || (!rental.rescheduledAt && !newStart)}>
            {rental.rescheduledAt ? "Send to an admin" : "Reschedule"}
          </Button>
        </form>
      )}

      {open === "missing" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send({ type: "MISSING_ITEM", note }, "Sent to an admin");
          }}
        >
          <p className="text-on-surface-variant">
            An admin reviews it. If the item is not returned, the deposit goes to you.
          </p>
          <Label htmlFor="missing-note">What happened?</Label>
          <Textarea id="missing-note" value={note} onChange={(e) => setNote(e.target.value)} required />
          <Button type="submit" disabled={report.isPending || !note.trim()}>
            Send to an admin
          </Button>
        </form>
      )}
    </div>
  );
}
