"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRental } from "@/lib/hooks/useRentals";
import { PAID_STATUSES } from "@/lib/rentals/transitions";
import { cn } from "@/lib/utils";

type Message = { tone: "success" | "error" | "warning"; title: string; text: string };

// The payments callback redirects back with ?payment=<outcome>.
const OUTCOMES = {
  success: {
    tone: "success",
    title: "Payment received",
    text: "The days are booked. You can now see the owner's phone number.",
  },
  failed: {
    tone: "error",
    title: "Your payment did not go through",
    text: "You can try again until the days are released.",
  },
  refund: {
    tone: "warning",
    title: "You get a refund",
    text: "Your payment arrived, but the days were no longer held for you. Our team sends all of it back by hand.",
  },
  pending: {
    tone: "warning",
    title: "We are still confirming your payment",
    text: "Chapa has not answered yet. Refresh this page in a minute.",
  },
} as const satisfies Record<string, Message>;

const CONFIRMING: Message = {
  tone: "warning",
  title: "Confirming your payment",
  text: "This takes a few seconds. Don't pay again.",
};

const STILL_CHECKING: Message = {
  tone: "warning",
  title: "We are still checking with Chapa",
  text: "You can close this page. We send you an email when the payment is confirmed. Don't pay again.",
};

const TONES = {
  success: "border-success/50 bg-success/8",
  error: "border-error/50 bg-error/8",
  warning: "border-warning/50 bg-warning/8",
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

function Banner({ tone, title, text }: Message) {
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
      className={cn("mb-6 rounded-lg border px-4 py-3 text-on-surface", TONES[tone])}
    >
      <p className="font-semibold">{title}</p>
      <p className="text-body-sm text-on-surface-variant">{text}</p>
    </div>
  );
}
