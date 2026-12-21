"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, ShieldAlert } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { buttonVariants } from "@/components/ui/button";

type IdentityStatus = {
  enabled: boolean;
  verified: boolean;
  method: "NONE" | "FAYDA" | "ADMIN_MANUAL";
  revoked: boolean;
  label: string;
};

// The callback redirects back with ?fayda=<outcome>.
const OUTCOMES = {
  success: { ok: true, text: "Your identity is verified with Fayda." },
  failed: { ok: false, text: "Verification did not complete. Nothing was changed. Please try again." },
  cancelled: { ok: false, text: "You cancelled verification at Fayda. Nothing was changed." },
  duplicate: {
    ok: false,
    text: "This Fayda identity is already linked to another UniShare account. One national ID can verify only one account. Contact support if this is a mistake.",
  },
  busy: { ok: false, text: "Too many verification attempts. Wait a few minutes and try again." },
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

  const { data: status } = useQuery({
    queryKey: ["identity", "status"],
    queryFn: () => apiClient<IdentityStatus>("/identity/status"),
  });

  return (
    <div className="space-y-3">
      {outcome && (
        <p
          role="status"
          className={`rounded-lg border p-3 text-body-sm font-medium ${
            OUTCOMES[outcome].ok
              ? "border-success/30 bg-success/10 text-success"
              : "border-error/30 bg-error/10 text-error"
          }`}
        >
          {OUTCOMES[outcome].text}
        </p>
      )}
      {status && (
        <p className="inline-flex items-center gap-2 text-body-sm text-on-surface">
          {status.verified ? (
            <BadgeCheck className="h-4 w-4 text-success" aria-hidden="true" />
          ) : (
            <ShieldAlert className="h-4 w-4 text-warning" aria-hidden="true" />
          )}
          {status.label}
        </p>
      )}
      {/* FAY-15: only an admin can restore a removed verification. */}
      {status?.revoked && (
        <p className="text-body-sm text-on-surface-variant">
          An admin removed your verification. Contact support to restore it.
        </p>
      )}
      {status && !status.verified && !status.revoked && status.enabled && (
        <>
          <p className="text-body-sm text-on-surface-variant">
            Verify once with your Fayda national ID to list items and request rentals. You sign
            in on Fayda&apos;s own pages. UniShare keeps only the identifier Fayda gives it, not
            your photo, address or birth date.
          </p>
          {/* A real link: the start route redirects the whole page to Fayda. */}
          <a href="/api/v1/identity/fayda/start" className={buttonVariants()}>
            Verify with Fayda
          </a>
        </>
      )}
      {status && !status.verified && !status.revoked && !status.enabled && (
        <p className="text-body-sm text-on-surface-variant">
          For now an admin verifies accounts. You can list items and request rentals once
          verified.
        </p>
      )}
    </div>
  );
}
