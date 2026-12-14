import Link from "next/link";
import type { PayFailure } from "@/lib/hooks/usePayments";
import { ROUTES } from "@/lib/utils/constants";

const OFFLINE =
  "You seem to be offline. Check your connection, then try again.";

function SettingsLink({ children }: { children: React.ReactNode }) {
  return (
    <Link href={ROUTES.SETTINGS} className="font-medium text-primary underline">
      {children}
    </Link>
  );
}

export function PayFailureNotice({ failure }: { failure: PayFailure }) {
  if (failure.kind === "not_verified") return <VerifyIdNotice role="alert" />;
  return (
    <p role="alert" className="text-label-sm text-error">
      {failure.kind === "offline" ? OFFLINE : failure.message}
      {failure.kind === "contact_invalid" && (
        <>
          {" "}
          <SettingsLink>Update your phone number</SettingsLink>
        </>
      )}
    </p>
  );
}

/**
 * Renting and paying need a verified ID. Until self-service verification
 * (Fayda) exists, an admin verifies accounts, so the next step is to check
 * the status in Settings.
 */
export function VerifyIdNotice({ role }: { role?: "alert" }) {
  return (
    <div
      role={role}
      className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-body-sm text-on-surface"
    >
      <p className="font-medium">Your ID is not verified yet</p>
      <p className="mt-1 text-on-surface-variant">
        UniShare verifies every renter before they can book or pay. An admin
        reviews new accounts.{" "}
        <SettingsLink>Check your verification status</SettingsLink>
      </p>
    </div>
  );
}

/** The saved phone is not one Chapa accepts, so checkout will ask for it. */
export function PhoneNotice() {
  return (
    <p className="text-label-sm text-on-surface-variant">
      Chapa can&apos;t use the phone number on your account, so it will ask you
      for one at checkout. <SettingsLink>Fix your phone number</SettingsLink>
    </p>
  );
}

/** Shown while the browser leaves for Chapa, in case it never does. */
export function CheckoutFallbackLink({ href }: { href: string }) {
  return (
    <p className="text-label-sm text-on-surface-variant">
      Still here?{" "}
      <a href={href} className="font-medium text-primary underline">
        Open Chapa checkout
      </a>
    </p>
  );
}
