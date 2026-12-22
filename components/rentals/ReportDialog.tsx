"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { requestErrorMessage } from "@/components/auth/form-errors";
import { FormField } from "@/components/shared/FormField";
import { DatePicker } from "@/components/ui/date-picker";
import { Textarea } from "@/components/ui/textarea";
import {
  refreshRental,
  useRentalReport,
  type Rental,
  type RentalReport,
} from "@/lib/hooks/useRentals";
import { addDays, dayKey, daysBetween, todayKey, type DayKey } from "@/lib/utils/calendar";
import { formatDateRange, formatDay } from "@/lib/utils/format";
import { ActionDialog } from "./ActionDialog";
import type { Report } from "./reports";

/** A report to the other side or an admin, with what it causes and a note. */
export function ReportDialog({
  rental,
  report,
  onClose,
}: {
  rental: Rental;
  report: Report;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const send = useRentalReport();
  const [note, setNote] = useState("");
  const [newStart, setNewStart] = useState<DayKey | null>(null);
  const [tried, setTried] = useState(false);

  const needsDay = report.kind === "RESCHEDULE";
  const noteOptional = report.kind === "RESCHEDULE" || report.kind === "SECOND_NO_SHOW";
  const missingNote = !noteOptional && !note.trim();
  const length = daysBetween(dayKey(rental.startDate), dayKey(rental.endDate));

  const body = (): RentalReport => {
    const text = note.trim();
    switch (report.kind) {
      case "RESCHEDULE":
        return {
          type: "NO_SHOW",
          newStartDate: `${newStart}T00:00:00.000Z`,
          note: text || undefined,
        };
      case "SECOND_NO_SHOW":
        return { type: "NO_SHOW", note: text || undefined };
      case "OBJECTION":
        return { type: "HANDOVER_OBJECTION", note: text };
      case "MISSING":
        return { type: "MISSING_ITEM", note: text };
    }
  };

  const confirm = async () => {
    setTried(true);
    if (missingNote || (needsDay && !newStart)) return;
    try {
      await send.mutateAsync({ id: rental.id, report: body() });
      onClose();
      toast.success(report.done);
    } catch {
      // The dialog says why.
    }
  };

  return (
    <ActionDialog
      open
      title={report.question}
      description={report.causes}
      keep="Go back"
      action={report.action}
      busy="Sending…"
      danger={report.kind === "MISSING"}
      pending={send.isPending}
      error={send.error && requestErrorMessage(send.error)}
      onClose={() => {
        onClose();
        if (send.isError) void refreshRental(queryClient, rental.id);
      }}
      onConfirm={() => void confirm()}
    >
      {needsDay && (
        <div>
          <DatePicker
            mode="single"
            label="New first day"
            min={addDays(todayKey(), 1)}
            value={newStart}
            onChange={setNewStart}
          />
          <p className="mt-2 text-body-sm text-on-surface" aria-live="polite">
            {newStart
              ? `New days: ${formatDateRange(newStart, addDays(newStart, length))}. Return on ${formatDay(addDays(newStart, length))}.`
              : "Pick the new first day."}
          </p>
          {tried && !newStart && (
            <p role="alert" className="mt-1 text-body-sm text-error">
              Pick a day first.
            </p>
          )}
        </div>
      )}
      <FormField
        label={report.noteLabel}
        optional={noteOptional}
        hint="Both sides and the admins can read this."
        error={tried && missingNote ? "Say what happened" : undefined}
      >
        {(control) => (
          <Textarea
            {...control}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={send.isPending}
          />
        )}
      </FormField>
    </ActionDialog>
  );
}
