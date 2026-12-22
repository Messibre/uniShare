"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Notice } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { ApiError, apiClient } from "@/lib/api-client";
import { useResetPassword } from "@/lib/hooks/useAuth";
import { useAuthStore } from "@/lib/stores/auth-store";
import { ROUTES } from "@/lib/utils/constants";
import { passwordSchema } from "@/lib/validations";
import { AuthHeading, SubmitButton } from "./AuthPage";
import { showRequestError } from "./form-errors";
import { PasswordField } from "./PasswordField";
import { PASSWORD_HINT, passwordsMatch, recheckMatch } from "./password-rules";

const schema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Type the password again"),
  })
  .refine(...passwordsMatch);

/** The server refuses the link itself, not what was typed. */
const isDeadLink = (error: unknown) =>
  error instanceof ApiError && error.status === 400 && !error.data?.details;

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, setState] = useState<"form" | "done" | "dead">("form");
  const queryClient = useQueryClient();
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    mode: "onTouched",
  });
  const { errors, isSubmitting } = form.formState;
  const reset = useResetPassword();

  if (state === "dead") return <DeadLink announce />;
  if (state === "done") {
    return (
      <>
        <AuthHeading title="Your password is changed" announce>
          <p>Sign in with the new one. Your other devices will ask for it too.</p>
        </AuthHeading>
        <Button render={<Link href={ROUTES.LOGIN}>Sign in</Link>} />
      </>
    );
  }

  const onSubmit = form.handleSubmit(async ({ password }) => {
    try {
      await reset.mutateAsync({ token, password });
    } catch (error) {
      if (isDeadLink(error)) setState("dead");
      else showRequestError(form, error);
      return;
    }
    // The reset ended every session of the account. Drop this browser's too,
    // or "Sign in" would send a signed-in person to the dashboard instead.
    const { isAuthenticated, logout } = useAuthStore.getState();
    if (isAuthenticated) {
      await apiClient("/auth/logout", { method: "POST" }).catch(() => {});
      logout();
      queryClient.clear();
    }
    setState("done");
  });

  return (
    <>
      <AuthHeading title="Set a new password" />
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <PasswordField
          label="New password"
          hint={PASSWORD_HINT}
          autoComplete="new-password"
          error={errors.password?.message}
          {...form.register("password", { onChange: () => recheckMatch(form) })}
        />
        <PasswordField
          label="New password again"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...form.register("confirmPassword")}
        />
        {errors.root && <Notice tone="error">{errors.root.message}</Notice>}
        <SubmitButton busy={isSubmitting && "Saving…"}>Save new password</SubmitButton>
      </form>
    </>
  );
}

export function DeadLink({ announce }: { announce?: boolean }) {
  return (
    <>
      <AuthHeading title="This link no longer works" announce={announce}>
        <p>
          A reset link lasts 1 hour and works once. If you asked more than once, only the newest
          email counts.
        </p>
      </AuthHeading>
      <div className="flex flex-wrap items-center gap-2">
        <Button render={<Link href={ROUTES.FORGOT_PASSWORD}>Ask for a new link</Link>} />
        <Button variant="ghost" render={<Link href={ROUTES.LOGIN}>Back to sign in</Link>} />
      </div>
    </>
  );
}
