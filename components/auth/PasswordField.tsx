"use client";

import { useState } from "react";
import { FormField } from "@/components/shared/FormField";
import { Input } from "@/components/ui/input";

/** A password with a button that shows what was typed. */
export function PasswordField({
  label,
  hint,
  error,
  ...input
}: {
  label: string;
  hint?: React.ReactNode;
  error?: string;
} & React.ComponentProps<typeof Input>) {
  const [shown, setShown] = useState(false);
  return (
    <FormField label={label} hint={hint} error={error}>
      {(control) => (
        <div className="relative">
          <Input
            {...control}
            {...input}
            type={shown ? "text" : "password"}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="pr-18"
          />
          <button
            type="button"
            aria-label={`${shown ? "Hide" : "Show"} ${label.toLowerCase()}`}
            onClick={() => setShown(!shown)}
            className="absolute inset-y-0 right-0 flex w-16 items-center justify-center rounded-md text-label-md text-on-surface-variant transition-colors hover:text-on-surface"
          >
            {shown ? "Hide" : "Show"}
          </button>
        </div>
      )}
    </FormField>
  );
}
