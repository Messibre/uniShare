import Link from "next/link";
import { Notice } from "@/components/shared/States";
import { LinkButton } from "./LinkButton";
import type { PayFailure } from "@/lib/hooks/usePayments";
import { ROUTES } from "@/lib/utils/constants";

const VERIFICATION = `${ROUTES.PROFILE}#verification`;
const PHONE = `${ROUTES.PROFILE}#details`;

export function PayFailureNotice({ failure }: { failure: PayFailure }) {
  if (failure.kind === "not_verified") return <VerifyIdNotice role="alert" />;
  if (failure.kind === "contact_invalid") {
    return (
      <p role="alert" className="text-body-sm text-error">
        Chapa did not accept the phone number or email on your account.{" "}
        <Link href={PHONE} className="underline">
          Update your phone number
        </Link>
        , then try again.
      </p>
    );
  }
  return (
    <p role="alert" className="text-body-sm text-error">
      {failure.kind === "offline"
        ? "You seem to be offline. Check your connection, then try again."
        : failure.message}
    </p>
  );
}

/** Renting and paying need a verified account (V1). The profile page has the next step. */
export function VerifyIdNotice({ role }: { role?: "alert" }) {
  return (
    <div role={role}>
      <Notice tone="warning" title="Your account is not verified">
        You can pay once it is verified.
      </Notice>
      <LinkButton href={VERIFICATION} className="mt-3 w-full sm:w-auto">Get verified</LinkButton>
    </div>
  );
}

/** The saved phone is not one Chapa accepts, so checkout will ask for it. */
export function PhoneNotice() {
  return (
    <p className="text-body-sm text-on-surface-variant">
      Chapa can&apos;t use the phone number on your account, so it asks you for one.{" "}
      <Link href={PHONE}>Fix your phone number</Link>
    </p>
  );
}

/** Shown while the browser leaves for Chapa, in case it never does. */
export function CheckoutFallbackLink({ href }: { href: string }) {
  return (
    <p className="text-body-sm text-on-surface-variant">
      Still here? <a href={href}>Open Chapa checkout</a>
    </p>
  );
}
