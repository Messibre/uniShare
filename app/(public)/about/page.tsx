import type { Metadata } from "next";
import Link from "next/link";
import { SupportLink } from "@/components/legal/SupportLink";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/lib/utils/constants";
import { TimeLimits } from "./TimeLimits";

export const metadata: Metadata = {
  title: "About",
  description:
    "How UniShare lets people on campuses in Addis Ababa rent gear to each other: time limits, a held deposit, and an admin when two sides disagree.",
};

const WRAP = "mx-auto w-full max-w-7xl px-4 lg:px-6";

// Each line is a rule in docs/DECISIONS.md, listed in docs/CLAIMS.md.
const DOES = [
  {
    title: "Checks accounts first",
    text: "Nobody can rent or list until their account is verified, with Fayda where it is offered or by an admin.",
  },
  {
    title: "Holds the money",
    text: "The rent and the deposit stay with UniShare until the item is back. The owner is not paid before that.",
  },
  {
    title: "Decides when you can't agree",
    text: "An admin reads what both sides reported and decides where the deposit goes.",
  },
  {
    title: "Rents out items of its own",
    text: "For those, an admin answers your request instead of an owner. The time limits are the same.",
  },
];

const DOES_NOT = [
  {
    title: "Look at items before you do",
    text: "Listings go live without a review. Look at the item yourself when you meet.",
  },
  {
    title: "Deliver anything",
    text: "The two of you meet at the campus and meeting point on the listing.",
  },
  {
    title: "Pass on your phone number early",
    text: "The other side sees it only when the rental is paid.",
  },
  {
    title: "Refund days you don't use",
    text: "You can bring an item back early, but the rent stays the same.",
  },
];

const MISSING = [
  "Our team sends refunds and owner payouts by hand. Payouts go out once a week.",
  "Verification with Fayda is in a test phase. A badge from the test system says “Verified (Fayda sandbox)”.",
  "You can't add days to a rental you already have.",
];

export default function AboutPage() {
  return (
    <>
      <section className={`${WRAP} pt-10 pb-14 sm:pt-14 lg:pb-20`}>
        <h1 className="max-w-[16ch] text-display text-balance">
          How strangers can rent to each other
        </h1>
        <div className="mt-6 grid max-w-4xl gap-x-12 gap-y-4 text-body-lg text-pretty text-on-surface-variant md:grid-cols-2">
          <p className="text-body-lg">
            UniShare is a rental platform for campuses in Addis Ababa. People there rent gear to each
            other by the day, and UniShare lists some items of its own.
          </p>
          <p className="text-body-lg">
            Giving your camera to someone you just met is a risk. So is paying them first. A few
            plain rules make it fair for both.
          </p>
        </div>
      </section>

      <section aria-labelledby="limits" className="border-t border-outline">
        <div className={`${WRAP} py-14 lg:py-20`}>
          <h2 id="limits" className="text-title">
            Four answers, four time limits
          </h2>
          <p className="mt-3 max-w-[56ch] text-pretty text-on-surface-variant">
            A rental needs an answer from someone at four moments. If none comes, you already know what
            happens next.
          </p>
          <div className="mt-8 lg:mt-12">
            <TimeLimits />
          </div>
        </div>
      </section>

      <section
        aria-label="What UniShare does and does not do"
        className="border-t border-outline bg-surface-container-low"
      >
        <div className={`${WRAP} grid gap-x-16 gap-y-12 py-14 md:grid-cols-2 lg:py-20`}>
          <Lines title="What UniShare does" lines={DOES} />
          <Lines title="What it does not do" lines={DOES_NOT} />
        </div>
      </section>

      <section aria-labelledby="missing" className="border-t border-outline">
        <div className={`${WRAP} grid gap-x-16 gap-y-12 py-14 md:grid-cols-2 lg:py-20`}>
          <div>
            <h2 id="missing" className="text-title">
              Not finished yet
            </h2>
            <ul className="mt-6 space-y-4 text-pretty text-on-surface-variant">
              {MISSING.map((line) => (
                <li key={line} className="max-w-[52ch]">
                  {line}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-title">Ask us, or look around</h2>
            <p className="mt-6 max-w-[44ch] text-pretty text-on-surface-variant">
              Write to <SupportLink /> with a question or an idea. The{" "}
              <Link href="/terms">Terms</Link> have every rule in full.
            </p>
            <Button className="mt-6" render={<Link href={ROUTES.ITEMS}>Browse gear</Link>} />
          </div>
        </div>
      </section>
    </>
  );
}

function Lines({ title, lines }: { title: string; lines: { title: string; text: string }[] }) {
  return (
    <div>
      <h2 className="text-title">{title}</h2>
      <dl className="mt-6">
        {lines.map((line) => (
          <div key={line.title} className="border-t border-outline py-4">
            <dt className="text-h3">{line.title}</dt>
            <dd className="mt-1 max-w-[52ch] text-pretty text-on-surface-variant">{line.text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
