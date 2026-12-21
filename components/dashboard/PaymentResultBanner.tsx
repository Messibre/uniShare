"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { useRental } from "@/lib/hooks/useRentals";
import { PAID_STATUSES } from "@/lib/rentals/transitions";

// The payments callback redirects back with ?payment=<outcome>.
const OUTCOMES = {
  success: {
    Icon: CheckCircle2,
    text: "Payment received. Your rental is confirmed.",
    className: "border-success/30 bg-success/10 text-success",
  },
  failed: {
    Icon: XCircle,
    text: "Your payment did not go through. You can try again with the Pay button.",
    className: "border-error/30 bg-error/10 text-error",
  },
  refund: {
    Icon: XCircle,
    text: "Your payment went through, but this booking was no longer available. We will refund you.",
    className: "border-warning/30 bg-warning/10 text-warning",
  },
  pending: {
    Icon: Clock,
    text: "We are still confirming your payment with Chapa. Refresh this page in a minute to see the result.",
    className: "border-warning/30 bg-warning/10 text-warning",
  },
} as const;

const CONFIRMING = {
  Icon: Clock,
  text: "Confirming your payment…",
  className: "border-warning/30 bg-warning/10 text-warning",
};

const STILL_CHECKING = {
  Icon: Clock,
  text: "We are still checking with Chapa. You can close this page. We will email you when it is confirmed.",
  className: "border-warning/30 bg-warning/10 text-warning",
};

const RENTAL_PAGE = /^\/rentals\/([^/]+)$/;
const POLL_INTERVAL_MS = 3000;
const POLL_LIMIT_MS = 60 * 1000;

type PaymentOutcome = keyof typeof OUTCOMES;

function parseOutcome(value: string | null | undefined): PaymentOutcome | null {
  return value && Object.hasOwn(OUTCOMES, value)
    ? (value as PaymentOutcome)
    : null;
}

export function PaymentResultBanner() {
  const searchParams = useSearchParams();
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  // Read once: the param is removed from the URL right after the first render.
  const [outcome] = useState(() => parseOutcome(searchParams?.get("payment")));

  useEffect(() => {
    if (!searchParams?.has("payment")) return;
    const rest = new URLSearchParams(searchParams.toString());
    rest.delete("payment");
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [searchParams, pathname, router]);

  if (!outcome) return null;
  const rentalId = pathname.match(RENTAL_PAGE)?.[1];
  if (outcome === "pending" && rentalId) {
    return <ConfirmingPayment rentalId={rentalId} />;
  }
  return <Banner {...OUTCOMES[outcome]} />;
}

/**
 * The renter came back before the webhook confirmed the payment. Polls the
 * rental (the same query the page uses, so the page updates too) until it
 * leaves AWAITING_PAYMENT or a minute passes.
 */
function ConfirmingPayment({ rentalId }: { rentalId: string }) {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), POLL_LIMIT_MS);
    return () => clearTimeout(timer);
  }, []);

  // Polling stops once the latest data shows the rental left its hold.
  const { data: rental } = useRental(rentalId, {
    refetchInterval: (data) =>
      timedOut || (data !== undefined && data.status !== "AWAITING_PAYMENT")
        ? false
        : POLL_INTERVAL_MS,
  });
  const isSettled = rental !== undefined && rental.status !== "AWAITING_PAYMENT";
  const paid = (PAID_STATUSES as readonly string[]).includes(rental?.status ?? "");

  if (isSettled && paid) return <Banner {...OUTCOMES.success} />;
  if (timedOut || isSettled) return <Banner {...STILL_CHECKING} />;
  return <Banner {...CONFIRMING} />;
}

function Banner({
  Icon,
  text,
  className,
}: {
  Icon: typeof Clock;
  text: string;
  className: string;
}) {
  // The renter just came back from Chapa: start them on the result. The
  // element survives text changes, so later updates are announced in place.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      role="status"
      aria-live="polite"
      tabIndex={-1}
      className={`mb-6 flex items-start gap-3 rounded-xl border p-4 text-body-md font-medium outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${className}`}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <p>{text}</p>
    </div>
  );
}
