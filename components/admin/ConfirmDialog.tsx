"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { adminKeys } from "@/lib/hooks/useAdmin";
import { Notice } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { failure } from "./words";

export type Confirmation = {
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  /** The button, and what it says while it works. */
  confirm: string;
  saving: string;
  destructive?: boolean;
  disabled?: boolean;
  onConfirm: () => Promise<unknown>;
};

/**
 * Asks before a change that is hard to undo. It stays open while saving and
 * when the server refuses, so nothing typed is lost. `subject` is what the
 * question is about, or null when closed; its words stay in place while the
 * dialog closes.
 */
export function ConfirmDialog<T>({
  subject,
  onClose,
  focusAfter,
  children: describe,
}: {
  subject: T | null;
  onClose: () => void;
  /** Where focus goes after a change, when the row it came from is gone. */
  focusAfter?: (subject: T) => HTMLElement | null;
  children: (subject: T) => Confirmation;
}) {
  const queryClient = useQueryClient();
  const [last, setLast] = useState(subject);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = useRef(false);
  if (subject !== null && subject !== last) setLast(subject);
  const shown = subject ?? last;
  if (shown === null) return null;
  const { title, description, children, confirm, saving: savingLabel, destructive, disabled, onConfirm } =
    describe(shown);

  const close = () => {
    if (saving) return;
    // A refusal often means another admin got there first: show the new state.
    if (error) void queryClient.invalidateQueries({ queryKey: adminKeys.all });
    setError(null);
    onClose();
  };

  const run = async () => {
    setSaving(true);
    setError(null);
    changed.current = false;
    try {
      await onConfirm();
      changed.current = true;
      onClose();
    } catch (cause) {
      setError(failure(cause, "That didn't work. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AlertDialog
      open={subject !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <AlertDialogContent
        finalFocus={() => (changed.current && focusAfter?.(shown)) || true}
        aria-busy={saving}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {children}
        {error && <Notice tone="error">{error}</Notice>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={disabled || saving}
            onClick={run}
          >
            {saving ? savingLabel : confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Amounts and names in two columns, like a receipt, before money moves. */
export function Receipt({ lines }: { lines: { label: string; value: React.ReactNode; strong?: boolean }[] }) {
  return (
    <dl className="border-y border-outline py-2 tabular text-body-sm">
      {lines.map(({ label, value, strong }) => (
        <div key={label} className="flex justify-between gap-6 py-1">
          <dt className={strong ? "font-semibold text-on-surface" : "text-on-surface-variant"}>
            {label}
          </dt>
          <dd
            className={
              "min-w-0 text-right break-words text-on-surface" + (strong ? " font-semibold" : "")
            }
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
