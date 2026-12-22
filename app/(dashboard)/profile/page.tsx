"use client";

import { Suspense } from "react";
import Link from "next/link";
import { AccountSection } from "@/components/identity/AccountSection";
import { DetailsForm } from "@/components/identity/DetailsForm";
import { EmailForm } from "@/components/identity/EmailForm";
import { FaydaVerification } from "@/components/identity/FaydaVerification";
import { PageHeader } from "@/components/shared/PageHeader";
import { ErrorState } from "@/components/shared/States";
import { useUser } from "@/lib/hooks/useAuth";
import { useAuthStore } from "@/lib/stores/auth-store";
import { ROUTES } from "@/lib/utils/constants";
import ProfileLoading from "./loading";

/** Who the person is to others: verified or not, name, phone, campus, email. */
export default function ProfilePage() {
  const user = useAuthStore((s) => s.user);
  const { isPending, refetch, isFetching } = useUser();

  if (!user) {
    return isPending ? (
      <ProfileLoading />
    ) : (
      <ErrorState
        titleAs="h1"
        title="Your profile didn't load"
        onRetry={() => void refetch()}
        retrying={isFetching}
      />
    );
  }

  return (
    <>
      <PageHeader
        title="Profile"
        description={
          <>
            What others see when you rent or list. Password, payouts and theme are in{" "}
            <Link href={ROUTES.SETTINGS}>Settings</Link>.
          </>
        }
      />
      <AccountSection
        id="verification"
        title="Verification"
        description="Only verified people can rent or list."
      >
        <Suspense>
          <FaydaVerification />
        </Suspense>
      </AccountSection>
      <AccountSection
        id="details"
        title="Your details"
        description="Your name shows on your listings and requests."
      >
        <DetailsForm user={user} />
      </AccountSection>
      <AccountSection
        id="email"
        title="Email"
        description="You sign in with it. The other person in a rental sees it."
      >
        <EmailForm email={user.email} />
      </AccountSection>
    </>
  );
}
