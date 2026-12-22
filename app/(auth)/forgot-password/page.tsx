import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthSkeleton } from "@/components/auth/AuthPage";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Reset your password",
  description: "Ask for a link to set a new UniShare password.",
};

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<AuthSkeleton title="Reset your password" fields={1} />}>
      <ForgotPasswordForm />
    </Suspense>
  );
}
