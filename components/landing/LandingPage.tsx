import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight } from "lucide-react";
import { ItemProvenanceTag } from "@/components/items/ItemProvenance";
import { Footer } from "@/components/shared/Footer";
import { Navbar } from "@/components/shared/Navbar";
import { SafeImage } from "@/components/shared/SafeImage";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CAMPUSES, campusShortName } from "@/lib/campuses";
import { getCampusCounts, getLandingItems, orNull } from "@/lib/landing";
import { formatMoney } from "@/lib/money";
import { ROUTES } from "@/lib/utils/constants";
import { pluralize } from "@/lib/utils/format";
import { EXAMPLE } from "./example";
import { GearBoard } from "./GearBoard";

const WRAP = "mx-auto w-full max-w-7xl px-4 lg:px-6";

export function LandingPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <section className={`${WRAP} pt-10 pb-16 sm:pt-14 lg:pb-24`}>
          <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[1.6fr_1fr] lg:items-end">
            <h1 className="text-display">
              <span className="block text-balance">Need it for three days?</span>{" "}
              <span className="block text-balance">Rent it for three days.</span>
            </h1>
            <div>
              <p className="max-w-[44ch] text-body-lg text-pretty text-on-surface-variant">
                UniShare is gear rental on campuses in Addis Ababa. Rent cameras, calculators and
                event kit by the day, and meet the owner on campus.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button size="lg" render={<Link href={ROUTES.ITEMS}>Browse gear</Link>} />
                <Button
                  size="lg"
                  variant="outline"
                  render={<Link href={ROUTES.CREATE_ITEM}>List an item</Link>}
                />
              </div>
            </div>
          </div>
          <div className="mt-10 lg:mt-12">
            <GearBoard />
          </div>
        </section>

        <section aria-labelledby="listed" className="border-t border-outline">
          <div className={`${WRAP} py-14 lg:py-20`}>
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

        <section aria-labelledby="campuses" className="border-t border-outline">
          <div
            className={`${WRAP} grid gap-x-16 gap-y-8 py-14 lg:grid-cols-[1fr_1.9fr] lg:py-20`}
          >
            <div>
              <h2 id="campuses" className="text-title text-balance">
                You meet at a campus
              </h2>
              <p className="mt-3 max-w-[42ch] text-pretty text-on-surface-variant">
                Every listing names its campus and a meeting point. You see each other&apos;s phone
                number after the rental is paid.
              </p>
            </div>
            <Suspense fallback={<Campuses />}>
              <CampusesWithCounts />
            </Suspense>
          </div>
        </section>

        <Receipt />

        <section aria-labelledby="questions" className="border-t border-outline">
          <div className={`${WRAP} py-14 lg:py-20`}>
            <h2 id="questions" className="text-title">
              Before you ask
            </h2>
            <dl className="mt-8 gap-x-16 md:columns-2">
              {QUESTIONS.map(({ q, a }) => (
                <div key={q} className="mb-8 break-inside-avoid">
                  <dt className="text-h3">{q}</dt>
                  <dd className="mt-1.5 max-w-[58ch] text-pretty text-on-surface-variant">{a}</dd>
                </div>
              ))}
            </dl>
            <Link href="/terms" className="inline-flex min-h-11 items-center text-label-md">
              Read all the rules
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

const LISTED = "mt-6 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 lg:grid-cols-4";

async function Listed() {
  await connection();
  const items = await orNull(getLandingItems());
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
  await connection();
  return <Campuses counts={await orNull(getCampusCounts())} />;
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

/** One rental seen from both sides, in the order the money moves. */
const LEDGER: { when: string; what: string; renter?: number; owner?: number }[] = [
  {
    when: "Before you meet",
    what: `Rent, ${EXAMPLE.days} days at ${formatMoney(EXAMPLE.pricePerDay)}`,
    renter: -EXAMPLE.rent,
  },
  { when: "Before you meet", what: "Deposit", renter: -EXAMPLE.deposit },
  { when: "After the return", what: "Deposit back", renter: EXAMPLE.deposit },
  { when: "After the return", what: "Rent", owner: EXAMPLE.rent },
  { when: "After the return", what: "UniShare's 10%", owner: -EXAMPLE.commission },
];

const signed = (amount?: number) =>
  amount === undefined
    ? ""
    : `${amount < 0 ? "−" : "+"}${formatMoney(Math.abs(amount)).replace(" ETB", "")}`;

function Receipt() {
  return (
    <section
      aria-labelledby="receipt"
      className="border-t border-outline bg-surface-container-low"
    >
      <div
        className={`${WRAP} grid gap-x-16 gap-y-8 py-14 lg:grid-cols-[1.9fr_1fr] lg:items-start lg:py-20`}
      >
        <div className="lg:order-2">
          <h2 id="receipt" className="text-title text-balance">
            Where the money goes
          </h2>
          <p className="mt-3 max-w-[42ch] text-pretty text-on-surface-variant">
            The renter pays rent and deposit together, through Chapa. UniShare holds both until the
            item is back. Our team sends refunds and owner payouts by hand for now.
          </p>
          <p className="mt-6 text-h3">Own something you rarely use?</p>
          <p className="mt-1 max-w-[42ch] text-pretty text-on-surface-variant">
            You set the daily price and the deposit, and you say yes to each request.
          </p>
          <Button
            className="mt-4"
            variant="ink"
            render={<Link href={ROUTES.CREATE_ITEM}>List an item</Link>}
          />
        </div>
        <table className="w-full border-collapse font-mono text-[13px] tabular sm:text-body-sm">
          <caption className="mb-3 text-left font-sans text-body-sm text-on-surface-variant">
            Example: a camera for {EXAMPLE.days} days, in ETB
          </caption>
          <thead>
            <tr className="border-b border-input text-left [&>th]:py-2 [&>th]:font-medium">
              <th scope="col">
                <span className="sr-only">Payment</span>
              </th>
              <th scope="col" className="w-20 text-right sm:w-32">
                Renter
              </th>
              <th scope="col" className="w-20 text-right sm:w-32">
                Owner
              </th>
            </tr>
          </thead>
          <tbody>
            {LEDGER.map((row, i) => {
              const first = LEDGER[i - 1]?.when !== row.when;
              return (
                <tr
                  key={row.when + row.what}
                  className={first && i ? "border-t border-dashed border-input" : undefined}
                >
                  <th scope="row" className="py-2 pr-3 text-left font-normal">
                    <span
                      className={
                        first
                          ? "mt-1 mb-1.5 block font-sans text-label-sm text-on-surface-variant"
                          : "sr-only"
                      }
                    >
                      {row.when}
                    </span>
                    {row.what}
                  </th>
                  <td className="py-2 text-right align-bottom">{signed(row.renter)}</td>
                  <td className="py-2 text-right align-bottom">{signed(row.owner)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-input font-semibold [&>*]:pt-3">
              <th scope="row" className="text-left font-semibold">
                In the end
              </th>
              <td className="text-right">{signed(-EXAMPLE.rent)}</td>
              <td className="text-right">{signed(EXAMPLE.ownerGets)}</td>
            </tr>
          </tfoot>
        </table>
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
    q: "What if I bring it back late?",
    a: "There is no late fee. We send reminders, and an admin steps in if the item stays out.",
  },
  {
    q: "Who can rent or list?",
    a: "Anyone can browse. To ask for an item or list one, your account must be verified first, by Fayda where it is offered or by an admin.",
  },
  {
    q: "Can I pick it up today?",
    a: "No. The first day is tomorrow at the earliest, so the owner has time to answer.",
  },
];
