import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/legal/LegalPage";
import { SupportLink } from "@/components/legal/SupportLink";

export const metadata: Metadata = {
  title: "Terms",
  description:
    "The rules for renting and listing gear on UniShare: requests, payment, deposits, cancellations and fees.",
};

// Every rule here is in docs/DECISIONS.md. docs/CLAIMS.md says what backs it.
const SECTIONS: LegalSection[] = [
  {
    id: "acceptance",
    title: "Agreeing to these terms",
    body: (
      <p>
        By using UniShare, you agree to these terms. If you do not agree, do not use the platform.
      </p>
    ),
  },
  {
    id: "accounts",
    title: "Accounts and verification",
    body: (
      <>
        <p>
          You need an account to rent or list. Your account must be verified before you can publish
          a listing or request a rental.
        </p>
        <p>
          Verification uses Fayda, Ethiopia&apos;s national digital ID, where it is offered. An
          admin can also verify an account by hand. One national ID can verify only one account.
        </p>
        <p>Keep your password safe.</p>
      </>
    ),
  },
  {
    id: "listings",
    title: "Listings",
    body: (
      <>
        <p>
          Any verified user can list an item. Listings go live without review. The owner sets the
          daily price and the deposit. Each listing names a campus and a meeting point. UniShare
          also lists items it owns.
        </p>
        <p>
          Illegal items, weapons and hazardous materials are not allowed. Admins can remove any
          listing that breaks these terms.
        </p>
      </>
    ),
  },
  {
    id: "requests",
    title: "Requests and payment",
    body: (
      <>
        <ul>
          <li>You request the days you want.</li>
          <li>
            The owner has <strong>24 hours</strong> to approve or decline. With no answer, the
            request expires. For items UniShare owns, our admins answer within the same 24 hours.
          </li>
          <li>
            Approval holds the days. You then have <strong>10 hours</strong> to pay, or until the
            start date if that is sooner. If you do not pay, the hold is released.
          </li>
          <li>You pay the rent and the deposit together through Chapa.</li>
        </ul>
        <p>
          Rent is the number of days times the daily price. The start date counts and the return
          date does not. The price, deposit and dates are fixed once you pay.
        </p>
      </>
    ),
  },
  {
    id: "handover",
    title: "Handover and return",
    body: (
      <ul>
        <li>Each side sees the other&apos;s phone number only after payment.</li>
        <li>
          The owner confirms the handover in the app, and the renter has <strong>24 hours</strong>{" "}
          to object.
        </li>
        <li>
          After the return, both sides confirm the item&apos;s condition within{" "}
          <strong>24 hours</strong>.
        </li>
      </ul>
    ),
  },
  {
    id: "deposits",
    title: "Deposits",
    body: (
      <ul>
        <li>
          If both sides confirm the item came back in good condition, the full deposit is refunded.
        </li>
        <li>
          If they disagree, or either side does not answer, an admin reviews the rental. Silence
          never counts as agreement.
        </li>
        <li>
          If an item is never returned, an admin reviews the rental and the deposit goes to the
          owner.
        </li>
      </ul>
    ),
  },
  {
    id: "cancellations",
    title: "Cancellations and late returns",
    body: (
      <ul>
        <li>
          If either side cancels before the handover, the renter gets a full refund of the rent and
          the deposit.
        </li>
        <li>There are no late fees. A late rental gets reminders, and an admin follows up.</li>
        <li>Returning an item early does not refund the unused days.</li>
        <li>
          If someone does not turn up, the handover can be rescheduled once. After that, an admin
          reviews it.
        </li>
      </ul>
    ),
  },
  {
    id: "fees",
    title: "Fees",
    body: (
      <>
        <p>
          When a rental is completed, UniShare keeps 10% of the rent from the owner&apos;s earnings.
          The deposit is never charged commission. Cancelled, declined and expired requests pay no
          commission.
        </p>
        <p>
          UniShare pays Chapa&apos;s fees. They never come out of the owner&apos;s earnings or the
          renter&apos;s deposit.
        </p>
      </>
    ),
  },
  {
    id: "payouts",
    title: "Refunds and payouts",
    body: (
      <>
        <p>
          For now, our team sends refunds and owner payouts by hand. Payouts go out once a week.
          Owners add a payout account before their first payout.
        </p>
        <p>
          We email you when a payment is received and when a refund is sent. Other updates about a
          rental show in the app.
        </p>
      </>
    ),
  },
  {
    id: "disputes",
    title: "Disputes and liability",
    body: (
      <>
        <p>
          UniShare connects renters and owners and lists some items of its own. We do not inspect
          items that users list.
        </p>
        <p>
          When a rental goes wrong, an admin reviews it. Admins can remove accounts that break these
          terms or act fraudulently.
        </p>
      </>
    ),
  },
  {
    id: "law",
    title: "Governing law",
    body: (
      <p>
        These terms are governed by the laws of the Federal Democratic Republic of Ethiopia.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact",
    body: (
      <p>
        Questions about these terms: <SupportLink />. The{" "}
        <Link href="/privacy">Privacy policy</Link> says what we do with your details.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms"
      intro="The rules you agree to when you rent or list on UniShare."
      updated="December 2026"
      sections={SECTIONS}
    />
  );
}
