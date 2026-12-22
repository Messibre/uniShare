import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/legal/LegalPage";
import { SupportLink } from "@/components/legal/SupportLink";
import { ROUTES } from "@/lib/utils/constants";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "What UniShare keeps about you, who sees it, and how to correct it, get a copy or have it deleted.",
};

// docs/CLAIMS.md lists the code behind each statement.
const SECTIONS: LegalSection[] = [
  {
    id: "what-we-collect",
    title: "What we collect",
    body: (
      <ul>
        <li>Your name, email address and phone number.</li>
        <li>Your campus, if you choose one.</li>
        <li>
          Your password, stored only as a bcrypt hash. That is a scrambled form we cannot read.
        </li>
        <li>
          Your listings, item photos, rental requests and payments, and what you write when you
          report a problem.
        </li>
        <li>
          Your payout account, if you add one: the name on it, the number, and the bank or mobile
          money service.
        </li>
        <li>Your IP address, which we use to limit repeated requests.</li>
      </ul>
    ),
  },
  {
    id: "verification",
    title: "Identity verification",
    body: (
      <>
        <p>
          Verification with Fayda, Ethiopia&apos;s national digital ID, is in a test phase and may
          not be offered yet. If you verify with Fayda, we store:
        </p>
        <ul>
          <li>the identifier Fayda gives us for you</li>
          <li>whether it came from Fayda&apos;s test or live system</li>
          <li>the time you verified</li>
        </ul>
        <p>We use that identifier so one national ID verifies only one account.</p>
        <p>
          An admin can also verify or unverify an account by hand. The admin must give a reason, and
          the change is recorded in an audit log.
        </p>
      </>
    ),
  },
  {
    id: "how-we-use-it",
    title: "How we use it",
    body: (
      <>
        <p>
          We use your information to run rentals, take payments, verify accounts and contact you
          about your rentals.
        </p>
        <p>
          We email you when a payment is received or fails, when a refund is sent, and when you ask
          to reset your password. Everything else shows in the app.
        </p>
        <p>We do not sell your personal data.</p>
      </>
    ),
  },
  {
    id: "who-sees-it",
    title: "Who sees it",
    body: (
      <>
        <p>
          The other side of a rental sees your name and email from the first request, and your phone
          number only after payment. Admins see account,
          listing and rental details to run the platform.
        </p>
        <p>These services process data for us:</p>
        <ul>
          <li>
            <strong>Chapa</strong>, for payments. When you pay, it gets your name, your email, your
            phone number if you saved one, the amount, the item&apos;s name, and reference numbers
            for your account, the rental and the payment.
          </li>
          <li>
            <strong>Cloudinary</strong>, for item photos.
          </li>
          <li>
            <strong>Resend</strong>, for email.
          </li>
          <li>
            <strong>Upstash</strong>, for limiting repeated requests. It gets your IP address, and
            your email when you sign in.
          </li>
          <li>
            <strong>Sentry</strong>, for error reports.
          </li>
          <li>
            <strong>Vercel</strong>, for hosting, visit counts and page speed.
          </li>
          <li>
            <strong>Fayda</strong>, for verification, only if you use it.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "security",
    title: "How we protect it",
    body: (
      <p>
        The site is served over HTTPS. Your password is hashed with bcrypt and never stored in plain
        text.
      </p>
    ),
  },
  {
    id: "cookies",
    title: "Cookies",
    body: (
      <p>
        We use essential cookies to keep you signed in and to secure your session. While you are
        signed in, your browser also remembers your account details and your choice of light or dark.
        We do not use advertising trackers.
      </p>
    ),
  },
  {
    id: "your-rights",
    title: "Your rights",
    body: (
      <>
        <p>
          You can correct your details in your <Link href={ROUTES.PROFILE}>profile</Link>. To get a copy
          of your data or delete your account, email us at <SupportLink />.
        </p>
        <p>
          Deleting an account removes your name, email, phone number, payout account and Fayda
          record. Your listings come off the site. Rental and payment records stay for accounting.
        </p>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro="What we keep about you, who sees it, and what you can ask us to do with it."
      updated="December 2026"
      sections={SECTIONS}
    />
  );
}
