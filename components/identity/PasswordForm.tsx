"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { showRequestError } from "@/components/auth/form-errors";
import { PASSWORD_HINT, passwordsMatch } from "@/components/auth/password-rules";
import { PasswordField } from "@/components/auth/PasswordField";
import { ApiError } from "@/lib/api-client";
import { useChangePassword } from "@/lib/hooks/useAuth";
import { passwordSchema } from "@/lib/validations";
import { accountErrorMessage } from "./account-errors";
import { FormFooter } from "./FormFooter";

const schema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Repeat the new password"),
  })
  .refine(...passwordsMatch);

const EMPTY = { currentPassword: "", password: "", confirmPassword: "" };

export function PasswordForm() {
  const change = useChangePassword();
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: EMPTY,
  });
  const { errors, isDirty } = form.formState;

  const save = form.handleSubmit(async ({ currentPassword, password }) => {
    try {
      await change.mutateAsync({ currentPassword, newPassword: password });
      form.reset(EMPTY);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 401 &&
        /current password/i.test(error.message)
      ) {
        form.setError("currentPassword", { message: error.message }, { shouldFocus: true });
      } else {
        showRequestError(form, error, accountErrorMessage(error));
      }
    }
  });

  return (
    <form onSubmit={save} noValidate className="space-y-5">
      <PasswordField
        label="Current password"
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        {...form.register("currentPassword")}
      />
      <PasswordField
        label="New password"
        hint={PASSWORD_HINT}
        autoComplete="new-password"
        error={errors.password?.message}
        {...form.register("password")}
      />
      <PasswordField
        label="Repeat new password"
        autoComplete="new-password"
        error={errors.confirmPassword?.message}
        {...form.register("confirmPassword")}
      />
      <FormFooter
        label="Change password"
        busy="Changing…"
        pending={change.isPending}
        saved={change.isSuccess && !isDirty && "Password changed. You sign in again soon."}
        error={errors.root?.message}
      />
    </form>
  );
}
