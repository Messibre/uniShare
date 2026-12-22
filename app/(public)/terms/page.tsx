import { SUPPORT_EMAIL } from "@/lib/site";

const SECTIONS = [
  {
    title: "1. Acceptance of terms",
    body: "By using UniShare, you agree to these terms. If you do not agree, do not use the platform.",
  },
  {
    title: "2. Accounts and verification",
    body: "You need an account to rent or list. Your account must be verified before you can publish a listing or request a rental. Verification uses Fayda, Ethiopia's national digital ID, where it is offered. An admin can also verify an account by hand. One national ID can verify only one account. Keep your password safe.",
  },
  {
    title: "3. Listings",
    body: "Any verified user can list an item. Listings go live without review. The owner sets the daily price and the deposit. Each listing names a campus and a meeting point. UniShare also lists items it owns. Illegal items, weapons and hazardous materials are not allowed. Admins can remove any listing that breaks these terms.",
  },
  {
    title: "4. Requests and payment",
    body: "You request the dates you want. The owner has 24 hours to approve or decline. With no answer, the request expires. For items UniShare owns, our admins answer within the same 24 hours. Approval holds the dates, and you then have 10 hours to pay. If you do not pay, the hold is released. You pay the rent and the deposit together through Chapa. Rent is the number of days times the daily price. The start date counts and the return date does not. The price, deposit and dates are fixed once you pay.",
  },
  {
    title: "5. Handover and return",
    body: "Each side sees the other's phone number only after payment. The owner confirms the handover in the app, and the renter has 24 hours to object. After the return, both sides confirm the item's condition within 24 hours.",
  },
  {
    title: "6. Deposits",
    body: "If both sides confirm the item came back in good condition, the full deposit is refunded. If they disagree, or either side does not answer, an admin reviews the rental. Silence never counts as agreement. If an item is never returned, an admin reviews the rental and the deposit goes to the owner.",
  },
  {
    title: "7. Cancellations and late returns",
    body: "If either side cancels before the handover, the renter gets a full refund of the rent and the deposit. There are no late fees. A late rental gets reminders, and an admin follows up. Returning an item early does not refund the unused days. If someone does not turn up, the handover can be rescheduled once. After that, an admin reviews it.",
  },
  {
    title: "8. Fees",
    body: "When a rental is completed, UniShare keeps 10% of the rent from the owner's earnings. The deposit is never charged commission. Cancelled, declined and expired requests pay no commission. UniShare pays Chapa's fees. They never come out of the owner's earnings or the renter's deposit.",
  },
  {
    title: "9. Refunds and payouts",
    body: "For now, our team sends refunds and owner payouts by hand. Payouts go out once a week. Owners add a payout account before their first payout. We email you when a payment is received and when a refund is sent. Everything else shows in the app.",
  },
  {
    title: "10. Disputes and liability",
    body: "UniShare connects renters and owners and lists some items of its own. We do not inspect items that users list. When a rental goes wrong, an admin reviews it. Admins can remove accounts that break these terms or act fraudulently.",
  },
  {
    title: "11. Governing law",
    body: "These terms are governed by the laws of the Federal Democratic Republic of Ethiopia.",
  },
  {
    title: "12. Contact",
    body: `Questions about these terms: ${SUPPORT_EMAIL}.`,
  },
];

export default function TermsPage() {
  return (
    <div>
      <section className="border-b border-outline-variant bg-surface-container-low">
        <div className="mx-auto max-w-3xl px-4 py-14 lg:px-6 lg:py-16">
          <span className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-surface-container-lowest px-4 py-1.5 text-label-md font-medium text-on-surface-variant">
            Legal
          </span>
          <h1 className="mt-6 text-h1 font-bold tracking-tight text-on-surface">
            Terms &amp; Conditions
          </h1>
          <p className="mt-3 text-body-sm text-on-surface-variant">
            Last updated: December 2026
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-3xl px-4 py-14 lg:px-6">
        <div className="space-y-10">
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h2 className="text-h3 font-semibold text-on-surface">
                {section.title}
              </h2>
              <p className="mt-3 text-body-md leading-relaxed text-on-surface-variant">
                {section.body}
              </p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
