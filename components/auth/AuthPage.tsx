"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/** The top of every auth page. */
export function AuthHeading({
  title,
  children,
  announce,
}: {
  title: string;
  children?: React.ReactNode;
  /** This took the place of a form: move the focus here, so it is read out. */
  announce?: boolean;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (announce) ref.current?.focus();
  }, [announce]);
  return (
    <header className="mb-6">
      <h1 ref={ref} tabIndex={-1} className="text-balance outline-none">
        {title}
      </h1>
      {children && (
        <div className="mt-1.5 space-y-1.5 text-pretty text-on-surface-variant">{children}</div>
      )}
    </header>
  );
}

/**
 * Leaving a field checks it, and a new error would push the button away
 * between the press and the release, so the click would miss. Pressing the
 * button therefore does not leave the field.
 */
export const keepFocus = (event: React.MouseEvent) => event.preventDefault();

export function SubmitButton({
  busy,
  children,
}: {
  /** What is happening, while it is happening. */
  busy: string | false;
  children: React.ReactNode;
}) {
  return (
    <Button type="submit" className="w-full" disabled={!!busy} onMouseDown={keepFocus}>
      {busy || children}
    </Button>
  );
}

/** Hidden from people. Bots fill it in, and the server then refuses them. */
export function Honeypot(props: React.ComponentProps<"input">) {
  return (
    <div aria-hidden="true" className="hidden">
      <label htmlFor="website">Website</label>
      <input id="website" type="text" tabIndex={-1} autoComplete="off" {...props} />
    </div>
  );
}

/** The page's own heading over empty fields, while the form is on its way. */
export function AuthSkeleton({ title, fields }: { title: string; fields: number }) {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <AuthHeading title={title}>
        <Skeleton className="h-6 w-52" />
      </AuthHeading>
      <div aria-hidden="true" className="space-y-5">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="space-y-1.5">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-11 w-full" />
          </div>
        ))}
        <Skeleton className="h-11 w-full" />
      </div>
    </div>
  );
}
