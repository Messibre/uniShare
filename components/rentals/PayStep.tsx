"use client";

import { Button } from "@/components/ui/button";
import { usePayNow } from "@/lib/hooks/usePayments";
import type { Rental } from "@/lib/hooks/useRentals";
import { formatMoney } from "@/lib/money";
import { chapaPhone } from "@/lib/payment-contact";
import { useAuthStore } from "@/lib/stores/auth-store";
import {
  CheckoutFallbackLink,
  PayFailureNotice,
  PhoneNotice,
  VerifyIdNotice,
} from "./PayNotices";
import { paymentView } from "./payment-view";

/** The renter's way to Chapa while the days are held. */
export function PayStep({ rental, now }: { rental: Rental; now: number }) {
  const user = useAuthStore((s) => s.user);
  const { payNow, isPaying, checkoutUrl, failure } = usePayNow();
  const view = paymentView(rental);
  // Only inside the hold: once it ends the days are released.
  if (!("deadline" in view) || view.state === "awaiting_approval") return null;
  if (view.deadline.getTime() <= now) return null;
  if (!user?.isIdVerified) return <VerifyIdNotice />;

  const total = formatMoney(rental.totalPrice);
  return (
    <div className="space-y-2">
      <Button onClick={() => payNow(rental.id)} disabled={isPaying} className="w-full sm:w-auto">
        {isPaying
          ? "Opening Chapa…"
          : view.state === "failed"
            ? `Try again, ${total}`
            : view.state === "waiting"
              ? "Continue to Chapa"
              : `Pay ${total} with Chapa`}
      </Button>
      {failure ? (
        <PayFailureNotice failure={failure} />
      ) : checkoutUrl ? (
        <CheckoutFallbackLink href={checkoutUrl} />
      ) : (
        <p className="text-body-sm text-on-surface-variant">
          You leave UniShare to pay. Chapa brings you back here.
        </p>
      )}
      {user.phone && !chapaPhone(user.phone) && <PhoneNotice />}
    </div>
  );
}
