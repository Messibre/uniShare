"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/stores/auth-store";
import { ROUTES } from "@/lib/utils/constants";
import { PageLoader } from "@/components/shared/PageLoader";

interface GuestRouteProps {
  children: React.ReactNode;
  redirectTo?: string;
  /**
   * The form inside is signing the person in and sends them on itself. It
   * stays on screen, with its button busy, until the next page is there.
   */
  leaving?: boolean;
}

/**
 * Protects public routes (login, register) from authenticated users.
 * Redirects to dashboard if the user is already logged in.
 */
export function GuestRoute({
  children,
  redirectTo = ROUTES.DASHBOARD,
  leaving = false,
}: GuestRouteProps) {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuthStore();

  useEffect(() => {
    // If loading is complete and user is authenticated, redirect to dashboard
    if (!isLoading && isAuthenticated && !leaving) {
      router.replace(redirectTo);
    }
  }, [isLoading, isAuthenticated, leaving, router, redirectTo]);

  // A visitor gets the form at once. Someone who was signed in waits for the
  // session check, so the form doesn't flash before they are sent on.
  if (isAuthenticated && !leaving) return <PageLoader />;

  return <>{children}</>;
}
