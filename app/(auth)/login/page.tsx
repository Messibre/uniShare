import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthSkeleton } from "@/components/auth/AuthPage";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to UniShare to rent gear on campus or list your own.",
};

export default function LoginPage() {
  return (
    <Suspense fallback={<AuthSkeleton title="Sign in" fields={2} />}>
      <LoginForm />
    </Suspense>
  );
}
