"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FormField } from "@/components/shared/FormField";
import { Notice } from "@/components/shared/States";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api-client";
import { useLogin } from "@/lib/hooks/useAuth";
import { ROUTES } from "@/lib/utils/constants";
import { AuthHeading, SubmitButton, keepFocus } from "./AuthPage";
import { showRequestError } from "./form-errors";
import { GuestRoute } from "./GuestRoute";
import { PasswordField } from "./PasswordField";
import { redirectReason, useRedirectParam, withRedirect } from "./redirect";

const schema = z.object({
  email: z.email("Enter your email, like name@example.com"),
  password: z.string().min(1, "Enter your password"),
});

export function LoginForm() {
  const router = useRouter();
  const redirect = useRedirectParam();
  const expired = useSearchParams()?.get("expired") === "1";
  const destination = redirect ?? ROUTES.DASHBOARD;
  const reason = redirect && !expired && redirectReason(redirect);

  // No default values: they would wipe what a password manager filled in
  // before the page became interactive.
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    mode: "onTouched",
  });
  const { errors } = form.formState;
  const login = useLogin();
  const busy = login.isPending || login.isSuccess;

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      await login.mutateAsync(data);
      router.replace(destination);
    } catch (error) {
      const wrong = error instanceof ApiError && error.status === 401;
      showRequestError(
        form,
        error,
        wrong ? "The email or the password is wrong. Check both and try again." : undefined,
      );
    }
  });

  return (
    <GuestRoute redirectTo={destination} leaving={busy}>
      <AuthHeading title="Sign in">
        {reason && <p>You need to sign in to {reason}.</p>}
        <p>
          New here? <Link href={withRedirect(ROUTES.REGISTER, redirect)}>Create an account</Link>
        </p>
      </AuthHeading>

      {expired && (
        <Notice tone="warning" title="You were signed out after a while away" className="mb-5">
          Sign in to pick up where you left off.
        </Notice>
      )}

      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <FormField label="Email" error={errors.email?.message}>
          {(control) => (
            <Input
              {...control}
              {...form.register("email")}
              type="email"
              inputMode="email"
              autoComplete="username"
            />
          )}
        </FormField>
        <div>
          <PasswordField
            label="Password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...form.register("password")}
          />
          <Link
            href={withRedirect(ROUTES.FORGOT_PASSWORD, redirect)}
            onMouseDown={keepFocus}
            className="mt-1 inline-flex min-h-11 items-center text-body-sm"
          >
            Forgot your password?
          </Link>
        </div>
        {errors.root && <Notice tone="error">{errors.root.message}</Notice>}
        <SubmitButton busy={busy && "Signing in…"}>Sign in</SubmitButton>
      </form>
    </GuestRoute>
  );
}
