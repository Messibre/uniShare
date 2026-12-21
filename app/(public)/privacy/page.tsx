import { SUPPORT_EMAIL } from "@/lib/site";

const SECTIONS = [
  {
    title: "1. Information we collect",
    body: "Your name, email address and phone number. Your campus, if you choose one. Your password, stored only as a bcrypt hash. Your listings, item photos, rental requests and payments. Your IP address, which we use to limit repeated requests.",
  },
  {
    title: "2. Identity verification",
    body: "Verification with Fayda, Ethiopia's national digital ID, is in a test phase and may not be offered yet. If you verify with Fayda, we store the identifier Fayda gives us for you, whether it came from Fayda's test or live system, and the time you verified. We use that identifier so one national ID verifies only one account. An admin can also verify or unverify an account by hand. The admin must give a reason, and the change is recorded in an audit log.",
  },
  {
    title: "3. How we use your information",
    body: "We use your information to run rentals, take payments, verify accounts and contact you about your rentals. We email you when a payment is received, when a refund is sent, and when you ask to reset your password. Everything else shows in the app. We do not sell your personal data.",
  },
  {
    title: "4. Who sees your information",
    body: "The other side of a rental sees your phone number only after payment. Admins see account, listing and rental details to run the platform. These services process data for us: Chapa (payments), Cloudinary (item photos), Resend (email), Sentry (error reports), Vercel (hosting, visit counts and page speed) and Fayda (verification, only if you use it).",
  },
  {
    title: "5. Data security",
    body: "The site is served over HTTPS. Your password is hashed with bcrypt and never stored in plain text.",
  },
  {
    title: "6. Cookies",
    body: "We use essential cookies to keep you signed in and to secure your session. We do not use advertising trackers.",
  },
];

export default function PrivacyPage() {
  return (
    <div>
      <section className="border-b border-outline-variant bg-surface-container-low">
        <div className="mx-auto max-w-3xl px-4 py-14 lg:px-6 lg:py-16">
          <span className="inline-flex items-center gap-2 rounded-full border border-outline-variant bg-surface-container-lowest px-4 py-1.5 text-label-md font-medium text-on-surface-variant">
            Legal
          </span>
          <h1 className="mt-6 text-h1 font-bold tracking-tight text-on-surface">
            Privacy Policy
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

          <section>
            <h2 className="text-h3 font-semibold text-on-surface">
              7. Your rights
            </h2>
            <p className="mt-3 text-body-md leading-relaxed text-on-surface-variant">
              You can correct your details in your profile. To get a copy of
              your data or delete your account, email us at{" "}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-medium text-primary hover:underline"
              >
                {SUPPORT_EMAIL}
              </a>
              . Deleting an account removes your name, email and phone number.
              Rental and payment records stay for accounting.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
