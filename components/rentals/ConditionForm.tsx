"use client";

import { useState } from "react";
import { toast } from "sonner";
import { requestErrorMessage } from "@/components/auth/form-errors";
import { FormField } from "@/components/shared/FormField";
import { ImageUpload } from "@/components/shared/ImageUpload";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useRentalReport, type Rental } from "@/lib/hooks/useRentals";
import { formatMoney } from "@/lib/money";
import { focusFirstError } from "@/lib/utils/focus";
import { priceOf } from "./payment-view";
import type { Viewer } from "./turn";

type Verdict = "OK" | "PROBLEM";

/**
 * One side's answer on the returned item (H5). Nothing is chosen at first, so
 * nobody agrees by accident, and each choice says what it causes.
 */
export function ConditionForm({ rental, viewer }: { rental: Rental; viewer: Viewer }) {
  const report = useRentalReport();
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [note, setNote] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [tried, setTried] = useState(false);

  const isRenter = viewer === "RENTER";
  const { deposit } = priceOf(rental);
  const other = isRenter ? rental.ownerCondition : rental.renterCondition;
  const reviewing = rental.status === "DISPUTED";
  const back = `${deposit ? `the ${formatMoney(deposit)} deposit` : "the deposit"} goes back to ${isRenter ? "you" : "the renter"}`;
  const consequence: Record<Verdict, string> = {
    OK: reviewing
      ? "The admin reads your answer before deciding."
      : other === "OK"
        ? `Both sides agree: ${back}, and the rental is complete.`
        : `If the other side says so too, ${back}.`,
    PROBLEM: reviewing
      ? "The admin reads your answer before deciding."
      : "An admin looks at it and decides where the deposit goes.",
  };

  const needsChoice = tried && !verdict;
  const needsNote = tried && verdict === "PROBLEM" && !note.trim();

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (!verdict || (verdict === "PROBLEM" && !note.trim())) {
      focusFirstError(event.currentTarget);
      return;
    }
    try {
      await report.mutateAsync({
        id: rental.id,
        report: {
          type: "CONDITION",
          verdict,
          note: note.trim() || undefined,
          photoUrl: photoUrl || undefined,
        },
      });
      toast.success("Your answer is recorded");
    } catch {
      // Said above the button.
    }
  };

  return (
    <form onSubmit={submit} noValidate className="max-w-xl space-y-4">
      <fieldset
        disabled={report.isPending}
        data-error={needsChoice}
        aria-describedby={needsChoice ? "verdict-error" : undefined}
      >
        <legend className="sr-only">How did the item come back?</legend>
        <div className="divide-y divide-outline rounded-md border border-input bg-surface-container-lowest">
          {(
            [
              ["OK", "It is fine, as agreed"],
              ["PROBLEM", "There is a problem"],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className="flex min-h-14 cursor-pointer items-start gap-3 px-3 py-2.5 first:rounded-t-md last:rounded-b-md has-checked:bg-surface-container"
            >
              <input
                type="radio"
                name="verdict"
                value={value}
                checked={verdict === value}
                onChange={() => setVerdict(value)}
                className="mt-0.5"
              />
              <span>
                <span className="block text-body-sm font-medium text-on-surface">{label}</span>
                <span className="block text-body-sm font-normal text-on-surface-variant">
                  {consequence[value]}
                </span>
              </span>
            </label>
          ))}
        </div>
        {needsChoice && (
          <p id="verdict-error" role="alert" className="mt-1.5 text-body-sm text-error">
            Choose one of the two answers.
          </p>
        )}
      </fieldset>

      {verdict && (
        <>
          <FormField
            label={verdict === "PROBLEM" ? "What is wrong?" : "Note"}
            optional={verdict === "OK"}
            hint="Both sides and the admins can read this."
            error={needsNote ? "Say what is wrong with the item" : undefined}
          >
            {(control) => (
              <Textarea
                {...control}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={report.isPending}
              />
            )}
          </FormField>
          <div>
            <p className="mb-1.5 text-label-md">
              Photo <span className="font-normal text-on-surface-variant">(optional)</span>
            </p>
            <ImageUpload
              value={photoUrl}
              onChange={setPhotoUrl}
              onUploadingChange={setUploading}
              disabled={report.isPending}
            />
          </div>
        </>
      )}

      {report.error && (
        <p role="alert" className="text-body-sm text-error">
          {requestErrorMessage(report.error)}
        </p>
      )}
      <Button type="submit" disabled={report.isPending || uploading} className="w-full sm:w-auto">
        {report.isPending ? "Sending…" : uploading ? "Wait for the photo…" : "Send your answer"}
      </Button>
    </form>
  );
}
