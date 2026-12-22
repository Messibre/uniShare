"use client";

import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Nothing to show, and why. The empty day track is the same drawing the rest
 * of the app uses for dates, with nothing booked on it.
 */
export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-outline px-5 py-10 sm:px-8", className)}>
      <div aria-hidden="true" className="mb-6 flex h-6 max-w-56">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="flex-1 border-l border-outline last:border-r" />
        ))}
      </div>
      <p className="text-h3 text-on-surface">{title}</p>
      {description && (
        <p className="mt-1 max-w-[52ch] text-body-sm text-on-surface-variant">{description}</p>
      )}
      {action && <div className="mt-5 flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

/** A failed load. Never shown as "nothing here": the two mean different things. */
export function ErrorState({
  titleAs: Title = "p",
  title = "This didn't load",
  description = "Check your connection, then try again.",
  onRetry,
  retrying,
  action,
  className,
}: {
  /** "h1" when the error is the whole page. */
  titleAs?: "p" | "h1" | "h2";
  title?: string;
  description?: React.ReactNode;
  onRetry?: () => void;
  retrying?: boolean;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn("rounded-xl border border-error/40 px-5 py-8 sm:px-8", className)}
    >
      <Title className="text-h3 text-on-surface">{title}</Title>
      <p className="mt-1 max-w-[52ch] text-body-sm text-on-surface-variant">{description}</p>
      {(onRetry || action) && (
        <div className="mt-5 flex flex-wrap gap-2">
          {onRetry && (
            <Button variant="outline" onClick={onRetry} disabled={retrying}>
              <RotateCw aria-hidden="true" />
              {retrying ? "Trying again…" : "Try again"}
            </Button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}

const NOTICE = {
  info: "border-outline bg-surface-container-low",
  warning: "border-warning/50 bg-warning/8",
  error: "border-error/50 bg-error/8",
  success: "border-success/50 bg-success/8",
} as const;

/** A message that belongs to the page, not a toast. Errors are announced at once. */
export function Notice({
  tone = "info",
  title,
  children,
  action,
  className,
}: {
  tone?: keyof typeof NOTICE;
  title?: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : tone === "success" ? "status" : undefined}
      className={cn(
        "flex flex-col gap-3 rounded-lg border px-4 py-3 text-body-sm text-on-surface sm:flex-row sm:items-center sm:justify-between",
        NOTICE[tone],
        className,
      )}
    >
      <div className="min-w-0">
        {title && <p className="text-body-sm font-semibold">{title}</p>}
        {children && <div className="text-on-surface-variant">{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
