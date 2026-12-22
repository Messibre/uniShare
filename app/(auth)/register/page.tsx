import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthSkeleton } from "@/components/auth/AuthPage";
import { RegisterForm } from "@/components/auth/RegisterForm";

export const metadata: Metadata = {
  title: "Create account",
  description: "Create a UniShare account to rent gear on campuses in Addis Ababa, or list your own.",
};

export default function RegisterPage() {
  return (
    <Suspense fallback={<AuthSkeleton title="Create your account" fields={5} />}>
      <RegisterForm />
    </Suspense>
  );
}
