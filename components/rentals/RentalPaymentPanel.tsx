"use client";

import { useEffect, useState } from "react";
import { usePayNow } from "@/lib/hooks/usePayments";
import type { Rental } from "@/lib/hooks/useRentals";
import { useAuthStore } from "@/lib/stores/auth-store";
import { chapaPhone } from "@/lib/payment-contact";
import { formatDateTime } from "@/lib/utils/format";
import { formatMoney } from "@/lib/money";
import { Button } from "@/components/ui/button";
import {
  CheckoutFallbackLink,
  PayFailureNotice,
  PhoneNotice,
  VerifyIdNotice,
} from "./PayNotices";
import {
  failureReason,
  paymentView,
  priceBreakdown,
  shortRef,
  timeLeft,
  type PaymentView,
} from "./payment-view";

const STATUS: Record<PaymentView["state"], { label: string; className: string }> = {
  awaiting_approval: { label: "Waiting for the owner", className: "text-warning" },
  not_paid: { label: "Not paid", className: "text-warning" },
  waiting: { label: "Waiting for payment", className: "text-warning" },
  failed: { label: "Payment failed", className: "text-error" },
  paid: { label: "Paid", className: "text-success" },
  refund_due: { label: "Refund due", className: "text-warning" },
  closed: { label: "Not paid", className: "text-on-surface-variant" },
};

/** Re-renders every 15 seconds so the countdown stays current. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-on-surface-variant">{label}</dt>
      <dd className={strong ? "text-body-lg font-bold text-primary" : "font-medium text-on-surface"}>
        {value}
      </dd>
    </div>
  );
}

export function RentalPaymentPanel({
  rental,
  isRenter,
}: {
  rental: Rental;
  isRenter: boolean;
}) {
  const user = useAuthStore((s) => s.user);
  const now = useNow();
  const { payNow, isPaying, checkoutUrl, failure } = usePayNow();
  const view = paymentView(rental);
  const breakdown = priceBreakdown(rental);
  const status = STATUS[view.state];

  const left = "deadline" in view ? timeLeft(view.deadline, now) : null;
  // Only inside the hold: once it ends the dates are released.
  const canPay =
    isRenter &&
    left !== null &&
    (view.state === "not_paid" || view.state === "waiting" || view.state === "failed");
  const total = formatMoney(rental.totalPrice);
  const payLabel =
    view.state === "failed"
      ? "Try again"
      : view.state === "waiting"
        ? "Continue to Chapa"
        : `Pay ${total} with Chapa`;

  return (
    <div className="space-y-4 border-t border-outline/60 pt-4 text-body-sm">
      <dl className="space-y-1.5">
        {breakdown && (
          <>
            <Row
              label={`${breakdown.days} day${breakdown.days === 1 ? "" : "s"} × ${formatMoney(breakdown.pricePerDay)}`}
              value={formatMoney(breakdown.subtotal)}
            />
            {breakdown.deposit > 0 && (
              <Row label="Refundable deposit" value={formatMoney(breakdown.deposit)} />
            )}
          </>
        )}
        <Row label="Total" value={total} strong />
      </dl>

      <div className="rounded-lg border border-outline bg-surface-container-low p-3">
        <p className="text-label-sm text-on-surface-variant">Payment</p>
        <p className={`text-body-md font-semibold ${status.className}`}>{status.label}</p>
        <PaymentDetail view={view} left={left} />
      </div>

      {view.state === "paid" && (
        <section aria-label="Receipt" className="rounded-lg border border-success/30 bg-success/5 p-3">
          <h3 className="mb-2 text-body-md font-semibold text-on-surface">Receipt</h3>
          <dl className="space-y-1">
            <Row label="Amount" value={formatMoney(view.payment.amount)} />
            <Row label="Paid on" value={formatDateTime(view.payment.updatedAt)} />
            <Row label="Reference" value={shortRef(view.payment)} />
          </dl>
        </section>
      )}

      {canPay &&
        (user?.isIdVerified ? (
          <div className="space-y-2">
            <Button
              onClick={() => payNow(rental.id)}
              disabled={isPaying}
              className="w-full bg-primary-container text-on-primary-container hover:bg-primary-container/90"
            >
              {isPaying ? "Opening Chapa…" : payLabel}
            </Button>
            {failure ? (
              <PayFailureNotice failure={failure} />
            ) : checkoutUrl ? (
              <CheckoutFallbackLink href={checkoutUrl} />
            ) : (
              <p className="text-label-sm text-on-surface-variant">
                You will leave UniShare to pay. You will come back here.
              </p>
            )}
            {user.phone && !chapaPhone(user.phone) && <PhoneNotice />}
          </div>
        ) : (
          <VerifyIdNotice />
        ))}
    </div>
  );
}

function PaymentDetail({ view, left }: { view: PaymentView; left: string | null }) {
  const at = "deadline" in view ? formatDateTime(view.deadline) : "";
  const deadline = left
    ? `The owner approved. Pay within ${left} (by ${at}) or the dates are released.`
    : "The time to pay ran out and the dates were released. Request them again to book.";
  const lines: string[] = [];
  switch (view.state) {
    case "awaiting_approval":
      lines.push(
        left
          ? `Nothing to pay yet. The owner has until ${at} to approve or decline.`
          : "The owner did not answer in time, so this request expired.",
      );
      break;
    case "not_paid":
      lines.push(deadline);
      break;
    case "waiting":
      lines.push(
        `Checkout started ${formatDateTime(view.payment.createdAt)}. Ref ${shortRef(view.payment)}.`,
        deadline,
      );
      break;
    case "failed":
      lines.push(
        `${failureReason(view.payment)} You were not charged. Ref ${shortRef(view.payment)}.`,
        deadline,
      );
      break;
    case "paid":
      break; // The receipt below has the details.
    case "refund_due":
      lines.push(
        `Your payment arrived after this booking closed, so UniShare owes you a refund. Ref ${shortRef(view.payment)}.`,
      );
      break;
    case "closed":
      lines.push("No payment was taken.");
      break;
  }
  return (
    <>
      {lines.map((line) => (
        <p key={line} className="text-on-surface-variant">
          {line}
        </p>
      ))}
    </>
  );
}
