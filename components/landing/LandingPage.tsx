import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ItemProvenanceTag } from "@/components/items/ItemProvenance";
import { Footer } from "@/components/shared/Footer";
import { Navbar } from "@/components/shared/Navbar";
import { SafeImage } from "@/components/shared/SafeImage";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CAMPUSES, campusShortName } from "@/lib/campuses";
import { getCampusCounts, getLandingItems } from "@/lib/landing";
import { formatMoney } from "@/lib/money";
import { ROUTES } from "@/lib/utils/constants";
import { pluralize } from "@/lib/utils/format";
import { EXAMPLE } from "./example";
import { GearBoard } from "./GearBoard";

const WRAP = "mx-auto w-full max-w-7xl px-4 lg:px-6";
const SPACE = "py-20 lg:py-32";

export function LandingPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <section
          className={`${WRAP} grid items-center gap-x-20 gap-y-14 pt-14 pb-24 sm:pt-20 lg:grid-cols-[1.35fr_1fr] lg:pt-24 lg:pb-36`}
        >
          <div>
            <h1 className="text-display lg:text-[clamp(2.75rem,4.4vw,3.5rem)]">
              <span className="block text-balance">Need it for three days?</span>{" "}
              <span className="block text-balance">Rent it for three days.</span>
            </h1>
            <p className="mt-7 max-w-[38ch] text-body-lg text-pretty text-on-surface-variant">
              Rent cameras, calculators and event kit from people on campuses in Addis Ababa.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button size="lg" render={<Link href={ROUTES.ITEMS}>Browse gear</Link>} />
              <Button
                size="lg"
                variant="outline"
                render={<Link href={ROUTES.CREATE_ITEM}>List an item</Link>}
              />
            </div>
          </div>
          <ThreeDays />
        </section>

        <section aria-labelledby="how" className="bg-surface-container-low">
          <div className={`${WRAP} ${SPACE}`}>
            <h2 id="how" className="text-title">
              How a rental works
            </h2>
            <div className="mt-10 lg:mt-16">
              <GearBoard />
            </div>
          </div>
        </section>

        <section aria-labelledby="listed">
          <div className={`${WRAP} ${SPACE}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-6">
              <h2 id="listed" className="text-title">
                Listed right now
              </h2>
              <Link
                href={ROUTES.ITEMS}
                className="inline-flex min-h-11 items-center gap-1.5 text-label-md"
              >
                See everything
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <Suspense fallback={<ListedFallback />}>
              <Listed />
            </Suspense>
          </div>
        </section>

        <Money />

        <section aria-labelledby="campuses" className="border-t border-outline">
          <div className={`${WRAP} ${SPACE} grid gap-x-20 gap-y-10 lg:grid-cols-[1fr_1.6fr]`}>
            <div>
              <h2 id="campuses" className="text-title text-balance">
                You meet at a campus
              </h2>
              <p className="mt-4 max-w-[36ch] text-pretty text-on-surface-variant">
                Every listing names its campus and a meeting point.
              </p>
            </div>
            <Suspense fallback={<Campuses />}>
              <CampusesWithCounts />
            </Suspense>
          </div>
        </section>

        <section aria-labelledby="questions" className="border-t border-outline">
          <div className={`${WRAP} ${SPACE} grid gap-x-20 gap-y-10 lg:grid-cols-[1fr_1.6fr]`}>
            <div>
              <h2 id="questions" className="text-title">
                Before you ask
              </h2>
              <Link href="/terms" className="mt-3 inline-flex min-h-11 items-center text-label-md">
                Read all the rules
              </Link>
            </div>
            <dl className="space-y-10">
              {QUESTIONS.map(({ q, a }) => (
                <div key={q}>
                  <dt className="text-h3">{q}</dt>
                  <dd className="mt-2 max-w-[58ch] text-pretty text-on-surface-variant">{a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

/** The whole offer in one picture: one thing, and the three days it is yours. */
function ThreeDays() {
  return (
    <figure>
      <div className="rounded-2xl bg-[#ebe7df] px-6 pt-10 pb-6 sm:px-10 sm:pt-12 sm:pb-8">
        <Image
          src="/gear/camera.webp"
          alt="A mirrorless camera"
          width={408}
          height={341}
          priority
          sizes="(min-width: 40rem) 300px, 60vw"
          className="mx-auto h-auto w-3/5 max-w-75"
        />
        <div
          aria-hidden="true"
          className="mt-8 grid grid-cols-3 rounded-lg bg-primary-container text-center text-label-md text-[#111] sm:mt-10"
        >
          {["Wed", "Thu", "Fri"].map((day) => (
            <span key={day} className="border-l border-black/15 py-3.5 first:border-l-0">
              {day}
            </span>
          ))}
        </div>
      </div>
      <figcaption className="mt-4 text-body-sm text-on-surface-variant">
        Example: a camera for {EXAMPLE.days} days, {formatMoney(EXAMPLE.rent)}
      </figcaption>
    </figure>
  );
}

const LISTED = "mt-10 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-4";

// Saved with the page and refreshed every minute, so nobody waits for the database.
async function Listed() {
  const items = await getLandingItems();
  if (!items?.length) {
    return (
      <p className="mt-4 text-on-surface-variant">
        {items
          ? "Nothing is listed yet. You could be the first."
          : "The listings didn't load here. Open Browse to see them."}
      </p>
    );
  }
  return (
    <ul className={LISTED}>
      {items.map((item) => (
        <li key={item.id}>
          <Link
            href={ROUTES.ITEM_DETAIL(item.id)}
            className="group block rounded-xl text-on-surface hover:no-underline"
          >
            <span className="relative block aspect-[4/5] overflow-hidden rounded-xl bg-surface-container">
              <SafeImage
                sizes="(min-width: 80rem) 300px, (min-width: 64rem) 23vw, 48vw"
                src={item.imageUrl}
                alt=""
                category={item.category}
                className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-103"
              />
              <span className="absolute top-2 left-2">
                <ItemProvenanceTag item={item} />
              </span>
            </span>
            <span className="mt-3 block text-label-md group-hover:underline group-hover:underline-offset-4">
              {item.name}
            </span>
            <span className="mt-0.5 block text-body-sm text-on-surface-variant">
              {campusShortName(item.campusId)}
            </span>
            <span className="mt-1 block text-body-sm tabular">
              <span className="font-semibold">{formatMoney(item.pricePerDay)}</span> a day
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ListedFallback() {
  return (
    <div className={LISTED} aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i}>
          <Skeleton className="aspect-[4/5] rounded-xl" />
          <Skeleton className="mt-3 h-5 w-3/4" />
          <Skeleton className="mt-1.5 h-10 w-1/2" />
        </div>
      ))}
    </div>
  );
}

async function CampusesWithCounts() {
  return <Campuses counts={await getCampusCounts()} />;
}

function Campuses({ counts }: { counts?: Record<string, number> | null }) {
  return (
    <ul className="border-t border-outline">
      {CAMPUSES.map(({ id, name }) => {
        const count = counts?.[id];
        return (
          <li key={id} className="border-b border-outline">
            <Link
              href={`${ROUTES.ITEMS}?campus=${id}`}
              className="group flex min-h-14 items-center justify-between gap-4 py-2 text-on-surface hover:no-underline"
            >
              <span className="text-body-lg font-medium tracking-[-0.01em] group-hover:underline group-hover:underline-offset-4">
                {name}
              </span>
              <span className="shrink-0 text-body-sm tabular text-on-surface-variant">
                {count ? pluralize(count, "item") : null}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** The example rental's money, in the three amounts people ask about. */
const AMOUNTS = [
  {
    label: "You pay",
    amount: EXAMPLE.total,
    text: `${formatMoney(EXAMPLE.rent)} rent and a ${formatMoney(EXAMPLE.deposit)} deposit, together through Chapa.`,
  },
  {
    label: "You get back",
    amount: EXAMPLE.deposit,
    text: "The full deposit, when you both confirm the item is fine.",
  },
  {
    label: "The owner earns",
    amount: EXAMPLE.ownerGets,
    text: "The rent, less 10% for UniShare.",
  },
];

function Money() {
  return (
    <section aria-labelledby="money" className="border-t border-outline">
      <div className={`${WRAP} ${SPACE}`}>
        <h2 id="money" className="text-title text-balance">
          What {EXAMPLE.days} days with the camera cost
        </h2>
        <dl className="mt-10 grid gap-x-12 gap-y-10 md:grid-cols-3 lg:mt-14">
          {AMOUNTS.map(({ label, amount, text }) => (
            <div key={label}>
              <dt className="text-label-md text-on-surface-variant">{label}</dt>
              <dd>
                <span className="mt-2 block text-title tabular">{formatMoney(amount)}</span>
                <span className="mt-3 block max-w-[32ch] text-pretty text-on-surface-variant">
                  {text}
                </span>
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-12 max-w-[60ch] text-body-sm text-pretty text-on-surface-variant">
          UniShare holds the money until the item is back. For now, our team sends refunds and
          payouts by hand.
        </p>
      </div>
    </section>
  );
}

// Every answer is a rule in docs/DECISIONS.md, listed in docs/CLAIMS.md.
const QUESTIONS = [
  {
    q: "What if the owner doesn't answer?",
    a: "The request ends after 24 hours. You have paid nothing, so there is nothing to get back.",
  },
  {
    q: "What if my plans change?",
    a: "Cancel before you meet and you get the rent and the deposit back in full. The same is true if the owner cancels.",
  },
  {
    q: "What if something comes back damaged?",
    a: "The owner or the renter can say so within 24 hours of the return. An admin then looks at it and decides where the deposit goes.",
  },
  {
    q: "Who can rent or list?",
    a: "Anyone can browse. To ask for an item or list one, your account must be verified first, by Fayda where it is offered or by an admin.",
  },
];
