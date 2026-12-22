"use client";

import Link from "next/link";
import { AccountSection } from "@/components/identity/AccountSection";
import { PasswordForm } from "@/components/identity/PasswordForm";
import { PayoutAccountForm } from "@/components/payouts/PayoutAccountForm";
import { PageHeader } from "@/components/shared/PageHeader";
import { ThemePicker } from "@/components/shared/ThemeToggle";
import { Button } from "@/components/ui/button";
import { useLogout } from "@/lib/hooks/useAuth";
import { ROUTES } from "@/lib/utils/constants";

/** How the app works for the person: money, password, look, and leaving. */
export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Settings"
        description={
          <>
            Your name, phone, campus and verification are in{" "}
            <Link href={ROUTES.PROFILE}>Profile</Link>.
          </>
        }
      />
      <AccountSection
        id="payouts"
        title="Payout account"
        description="Where we send what you earn as an owner. Our team sends payouts by hand once a week."
      >
        <PayoutAccountForm />
      </AccountSection>
      <AccountSection
        id="password"
        title="Password"
        description="Changing it signs you out on every device within 15 minutes, this one too."
      >
        <PasswordForm />
      </AccountSection>
      <AccountSection id="theme" title="Theme" description="System follows your device.">
        <ThemePicker className="max-w-sm" />
      </AccountSection>
      <AccountSection
        id="account"
        title="Your account"
        description={
          <>
            To delete your account, write to us. The{" "}
            <Link href="/privacy">privacy page</Link> says how, and what we keep.
          </>
        }
      >
        <SignOut />
      </AccountSection>
    </>
  );
}

function SignOut() {
  const { mutate, isPending, isSuccess } = useLogout();
  // It stays busy until the browser leaves the page.
  const leaving = isPending || isSuccess;
  return (
    <Button variant="outline" onClick={() => mutate()} disabled={leaving}>
      {leaving ? "Signing out…" : "Sign out"}
    </Button>
  );
}
