"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/shared/States";
import { ROUTES } from "@/lib/utils/constants";

interface RouteErrorProps {
  error: Error & { digest?: string };
  /** Next.js fetches and renders the page again. */
  retry: () => void;
  title?: string;
  description?: string;
  homeHref?: string;
  homeLabel?: string;
}

/** The body of every error.tsx. */
export function RouteError({
  error,
  retry,
  title = "This page didn't load",
  description,
  homeHref = ROUTES.ITEMS,
  homeLabel = "Browse gear",
}: RouteErrorProps) {
  useEffect(() => {
    console.error("route error:", error);
  }, [error]);

  return (
    <ErrorState
      titleAs="h1"
      title={title}
      description={description}
      onRetry={retry}
      action={
        <Button variant="ghost" render={<Link href={homeHref}>{homeLabel}</Link>} />
      }
    />
  );
}
