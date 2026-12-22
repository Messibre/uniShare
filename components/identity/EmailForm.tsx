"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { showRequestError } from "@/components/auth/form-errors";
import { ActionDialog } from "@/components/rentals/ActionDialog";
import { FormField } from "@/components/shared/FormField";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api-client";
import { useUpdateProfile } from "@/lib/hooks/useAuth";
import { accountErrorMessage } from "./account-errors";
import { FormFooter } from "./FormFooter";

const schema = z.object({ email: z.string().trim().email("Enter an email like name@example.com") });

/**
 * The address is changed at once, without a confirmation email, and a typo
 * locks the person out. So it is shown back to them first.
 */
export function EmailForm({ email }: { email: string }) {
  const update = useUpdateProfile();
  const [asking, setAsking] = useState<string | null>(null);
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    values: { email },
  });
  const { errors, isDirty } = form.formState;

  const save = async () => {
    try {
      await update.mutateAsync({ email: asking! });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        form.setError("email", { message: "Another account uses this email" });
      } else {
        showRequestError(form, error, accountErrorMessage(error));
      }
    }
    setAsking(null);
  };

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={form.handleSubmit((data) => {
        if (data.email !== email) setAsking(data.email);
      })}
    >
      <FormField label="Email" error={errors.email?.message}>
        {(control) => (
          <Input {...control} {...form.register("email")} type="email" autoComplete="email" />
        )}
      </FormField>
      <FormFooter
        label="Change email"
        busy="Changing…"
        pending={update.isPending}
        saved={update.isSuccess && !isDirty && "Email changed"}
        error={errors.root?.message}
        variant="outline"
      />
      <ActionDialog
        open={asking !== null}
        title="Is this email right?"
        description={
          <>
            <span className="block font-medium break-all text-on-surface">{asking}</span>
            You sign in with it from now on, and every message goes there. We don&apos;t send a test
            email first.
          </>
        }
        keep="Go back"
        action="Change email"
        busy="Changing…"
        pending={update.isPending}
        onClose={() => setAsking(null)}
        onConfirm={() => void save()}
      />
    </form>
  );
}
