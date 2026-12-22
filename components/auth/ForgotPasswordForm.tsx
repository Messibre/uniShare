"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FormField } from "@/components/shared/FormField";
import { Notice } from "@/components/shared/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useForgotPassword } from "@/lib/hooks/useAuth";
import { ROUTES } from "@/lib/utils/constants";
import { AuthHeading, Honeypot, SubmitButton } from "./AuthPage";
import { requestErrorMessage, showRequestError } from "./form-errors";
import { useRedirectParam, withRedirect } from "./redirect";

const schema = z.object({
  email: z.email("Enter your email, like name@example.com"),
  website: z.string().optional(),
});

/**
 * Open to signed-in people too: someone who forgot the password of the
 * account they are using has no other way to change it.
 */
export function ForgotPasswordForm() {
  const loginHref = withRedirect(ROUTES.LOGIN, useRedirectParam());
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    mode: "onTouched",
  });
  const { errors } = form.formState;
  const request = useForgotPassword();

  if (sentTo) {
    return <LinkSent email={sentTo} loginHref={loginHref} onChange={() => setSentTo(null)} />;
  }

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      await request.mutateAsync(data);
      setSentTo(data.email);
    } catch (error) {
      showRequestError(form, error);
    }
  });

  return (
    <>
      <AuthHeading title="Reset your password">
        <p>Enter the email you signed up with. We send you a link to set a new password.</p>
      </AuthHeading>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <Honeypot {...form.register("website")} />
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
        {errors.root && <Notice tone="error">{errors.root.message}</Notice>}
        <SubmitButton busy={request.isPending && "Sending…"}>Send the link</SubmitButton>
      </form>
      <Link href={loginHref} className="mt-3 inline-flex min-h-11 items-center text-body-sm">
        Back to sign in
      </Link>
    </>
  );
}

function LinkSent({
  email,
  loginHref,
  onChange,
}: {
  email: string;
  loginHref: string;
  onChange: () => void;
}) {
  const again = useForgotPassword();
  return (
    <>
      <AuthHeading title="Check your email" announce>
        <p>
          If <strong className="font-medium break-words text-on-surface">{email}</strong> has an
          account, a link to set a new password is on its way.
        </p>
      </AuthHeading>
      <ul className="mb-6 divide-y divide-outline border-y border-outline text-body-sm">
        {/* forgot-password/route.ts: one hour, one use, and a new link ends the old one. */}
        <li className="py-3">The link works for 1 hour, and only once.</li>
        <li className="py-3">Nothing there? Look in your spam folder too.</li>
        <li className="py-3">If you ask again, only the newest link works.</li>
      </ul>
      {again.isSuccess && (
        <Notice tone="success" className="mb-4">
          We sent it again. Use the newest email.
        </Notice>
      )}
      {again.isError && (
        <Notice tone="error" className="mb-4">
          {requestErrorMessage(again.error)}
        </Notice>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={again.isPending} onClick={() => again.mutate({ email })}>
          {again.isPending ? "Sending…" : "Send it again"}
        </Button>
        <Button variant="ghost" onClick={onChange}>
          Use another email
        </Button>
      </div>
      <Link href={loginHref} className="mt-3 inline-flex min-h-11 items-center text-body-sm">
        Back to sign in
      </Link>
    </>
  );
}
