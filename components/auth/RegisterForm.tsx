"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FormField } from "@/components/shared/FormField";
import { Notice } from "@/components/shared/States";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api-client";
import { useRegister } from "@/lib/hooks/useAuth";
import { ROUTES } from "@/lib/utils/constants";
import { PHONE_ERROR, normalizeEthiopianPhone, passwordSchema } from "@/lib/validations";
import { AuthHeading, Honeypot, SubmitButton } from "./AuthPage";
import { showRequestError } from "./form-errors";
import { GuestRoute } from "./GuestRoute";
import { PasswordField } from "./PasswordField";
import { PASSWORD_HINT, passwordsMatch, recheckMatch } from "./password-rules";
import { redirectReason, useRedirectParam, withRedirect } from "./redirect";

// The same rules as registerSchema on the server. The phone is sent as typed:
// the server turns it into its stored form.
const schema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name"),
    email: z.email("Enter your email, like name@example.com"),
    phone: z
      .string()
      .refine((v) => !v.trim() || normalizeEthiopianPhone(v) !== null, PHONE_ERROR),
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Type the password again"),
    website: z.string().optional(),
  })
  .refine(...passwordsMatch);

export function RegisterForm() {
  const router = useRouter();
  const redirect = useRedirectParam();
  const destination = redirect ?? ROUTES.DASHBOARD;
  const reason = redirect && redirectReason(redirect);
  const loginHref = withRedirect(ROUTES.LOGIN, redirect);

  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    mode: "onTouched",
  });
  const { errors } = form.formState;
  const signUp = useRegister();
  const busy = signUp.isPending || signUp.isSuccess;
  const taken = signUp.error instanceof ApiError && signUp.error.status === 409;

  const onSubmit = form.handleSubmit(async ({ fullName, email, phone, password, website }) => {
    try {
      await signUp.mutateAsync({ fullName, email, phone, password, website });
      router.replace(destination);
    } catch (error) {
      showRequestError(form, error);
    }
  });

  return (
    <GuestRoute redirectTo={destination} leaving={busy}>
      <AuthHeading title="Create your account">
        {reason && <p>You need an account to {reason}.</p>}
        <p>
          Already have one? <Link href={loginHref}>Sign in</Link>
        </p>
      </AuthHeading>

      <Notice title="One check before you rent or list" className="mb-6">
        Your account must be verified first, with Fayda where it is offered or by an admin. You can
        browse without it.
      </Notice>

      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <Honeypot {...form.register("website")} />
        <FormField label="Full name" error={errors.fullName?.message}>
          {(control) => (
            <Input {...control} {...form.register("fullName")} type="text" autoComplete="name" />
          )}
        </FormField>
        <FormField label="Email" error={errors.email?.message}>
          {(control) => (
            <Input
              {...control}
              {...form.register("email")}
              type="email"
              inputMode="email"
              autoComplete="email"
            />
          )}
        </FormField>
        <FormField
          label="Phone"
          optional
          error={errors.phone?.message}
          // The error says the format again, so the hint doesn't have to.
          hint={`${errors.phone ? "" : "Like 0911223344 or +251911223344. "}The other side of a rental sees it only after payment.`}
        >
          {(control) => (
            <Input
              {...control}
              {...form.register("phone")}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
            />
          )}
        </FormField>
        <PasswordField
          label="Password"
          hint={PASSWORD_HINT}
          autoComplete="new-password"
          error={errors.password?.message}
          {...form.register("password", { onChange: () => recheckMatch(form) })}
        />
        <PasswordField
          label="Password again"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...form.register("confirmPassword")}
        />
        {errors.root && (
          <Notice tone="error">
            {taken ? (
              <>
                This email already has an account. <Link href={loginHref}>Sign in</Link> or{" "}
                <Link href={withRedirect(ROUTES.FORGOT_PASSWORD, redirect)}>
                  reset the password
                </Link>
                .
              </>
            ) : (
              errors.root.message
            )}
          </Notice>
        )}
        <div className="space-y-3">
          <p className="text-body-sm text-on-surface-variant">
            By creating an account you agree to the <Link href="/terms">Terms</Link>. The{" "}
            <Link href="/privacy">Privacy policy</Link> says what we do with your details.
          </p>
          <SubmitButton busy={busy && "Creating account…"}>Create account</SubmitButton>
        </div>
      </form>
    </GuestRoute>
  );
}
