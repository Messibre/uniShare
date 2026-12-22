"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { ErrorState } from "@/components/shared/States";
import { StatusLabel } from "@/components/shared/StatusLabel";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SUPPORT_EMAIL } from "@/lib/site";
import { cn } from "@/lib/utils";

type IdentityStatus = {
  enabled: boolean;
  verified: boolean;
  method: "NONE" | "FAYDA" | "ADMIN_MANUAL";
  revoked: boolean;
  label: string;
};

// The callback redirects back with ?fayda=<outcome>.
const OUTCOMES = {
  success: { ok: true, text: "You are verified with Fayda." },
  failed: { ok: false, text: "Verification did not complete. Nothing changed. Try again." },
  cancelled: { ok: false, text: "You cancelled verification at Fayda. Nothing changed." },
  duplicate: {
    ok: false,
    text: "This Fayda identity already belongs to another UniShare account. One national ID verifies one account. Contact support if this is a mistake.",
  },
  busy: { ok: false, text: "Too many attempts. Wait a few minutes, then try again." },
  revoked: { ok: false, text: "Your verification was removed by an admin. Contact support." },
} as const;

type Outcome = keyof typeof OUTCOMES;

function parseOutcome(value: string | null | undefined): Outcome | null {
  return value && Object.hasOwn(OUTCOMES, value) ? (value as Outcome) : null;
}

/** FAY-11: verification status, the Fayda button, and the result of the last attempt. */
export function FaydaVerification() {
  const searchParams = useSearchParams();
  const pathname = usePathname() ?? "/profile";
  const router = useRouter();
  // Read once: the param is removed from the URL right after the first render.
  const [outcome] = useState(() => parseOutcome(searchParams?.get("fayda")));

  useEffect(() => {
    if (!searchParams?.has("fayda")) return;
    const rest = new URLSearchParams(searchParams.toString());
    rest.delete("fayda");
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [searchParams, pathname, router]);

  const {
    data: status,
    isPending,
    isError,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["identity", "status"],
    queryFn: () => apiClient<IdentityStatus>("/identity/status"),
  });

  return (
    <div className="space-y-4">
      {outcome && (
        <p
          role="status"
          className={cn(
            "rounded-lg border px-4 py-3 text-body-sm",
            OUTCOMES[outcome].ok
              ? "border-success/50 bg-success/8"
              : "border-error/50 bg-error/8",
          )}
        >
          {OUTCOMES[outcome].text}
        </p>
      )}
      {isPending && <Skeleton className="h-6 w-56" />}
      {isError && (
        <ErrorState
          title="Your verification status didn't load"
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      )}
      {status && (
        <div>
          <StatusLabel
            label={status.label}
            tone={status.verified ? "good" : status.revoked ? "problem" : "waiting"}
            className="text-body-md whitespace-normal"
          />
          <p className="mt-1 text-pretty text-on-surface-variant">{explain(status)}</p>
        </div>
      )}
      {/* FAY-15: only an admin can restore a removed verification. */}
      {status && !status.verified && !status.revoked && status.enabled && (
        // A real link: the start route redirects the whole page to Fayda.
        <a href="/api/v1/identity/fayda/start" className={buttonVariants()}>
          Verify with Fayda
        </a>
      )}
    </div>
  );
}

const SUPPORT = <a href={`mailto:${SUPPORT_EMAIL}`}>contact support</a>;

function explain({ verified, revoked, enabled }: IdentityStatus) {
  if (verified) return "You can rent and list items.";
  if (revoked) return <>You can&apos;t rent or list now. To restore it, {SUPPORT}.</>;
  if (enabled) {
    return "Verify once with your Fayda national ID. You sign in on Fayda's own pages. UniShare keeps only the identifier Fayda gives it, not your photo, address or birth date.";
  }
  return <>For now an admin verifies accounts by hand. If you wait long, {SUPPORT}.</>;
}
