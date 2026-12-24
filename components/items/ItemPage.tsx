"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { accessTo, signInHref } from "@/components/items/request-days";
import { Booking } from "@/components/items/Booking";
import { ActionBar, Price } from "@/components/items/ItemPanel";
import { ItemMissing } from "@/components/items/ItemMissing";
import {
  GeneratedItemNotice,
  ItemProvenanceTag,
  itemImageUrl,
} from "@/components/items/ItemProvenance";
import { LISTING_MEANING } from "@/components/items/listing-copy";
import { PageHeader } from "@/components/shared/PageHeader";
import { SafeImage } from "@/components/shared/SafeImage";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { StatusLabel } from "@/components/shared/StatusLabel";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api-client";
import { campusName } from "@/lib/campuses";
import { useItem, type Item } from "@/lib/hooks/useItems";
import { formatMoney } from "@/lib/money";
import { listingStatus } from "@/lib/rentals/labels";
import { useAuthStore } from "@/lib/stores/auth-store";
import { ROUTES } from "@/lib/utils/constants";
import { formatDateRange } from "@/lib/utils/format";

const BACK = { href: ROUTES.ITEMS, label: "Browse gear" };
const LAYOUT =
  "flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_auto_1fr] lg:gap-x-14 lg:gap-y-6";

export function ItemPage() {
  const id = useParams<{ id: string }>()?.id ?? "";
  const user = useAuthStore((state) => state.user);
  const { data: item, error, isFetching, refetch } = useItem(id);

  if (!item) {
    if (!error) return <ItemSkeleton />;
    if (error instanceof ApiError && error.status === 404) return <ItemMissing />;
    return (
      <>
        <PageHeader title="Item" back={BACK} />
        <ErrorState
          titleAs="h2"
          title="This item didn't load"
          onRetry={() => refetch()}
          retrying={isFetching}
        />
      </>
    );
  }

  const access = accessTo(item, user);
  const campus = campusName(item.campusId);

  return (
    <>
      <PageHeader
        title={item.name}
        description={`Listed by ${listedBy(item)}${campus ? ` at ${campus}` : ""}`}
        back={BACK}
        actions={
          user?.role === "ADMIN" &&
          access !== "owner" && (
            <Link
              href={`/items/${item.id}/edit`}
              className={buttonVariants({ variant: "outline" })}
            >
              Edit listing
            </Link>
          )
        }
      />
      <GeneratedItemNotice item={item} />
      <div className={LAYOUT}>
        <div className="min-w-0 lg:row-span-3">
          <div className="relative aspect-4/3 overflow-hidden rounded-xl bg-surface-container">
            <SafeImage
              sizes="(min-width: 80rem) 800px, (min-width: 64rem) 62vw, 100vw"
              fetchPriority="high"
              src={itemImageUrl(item)}
              alt={item.name}
              category={item.category}
              loading="eager"
              className="size-full object-cover"
            />
            <span className="absolute top-3 left-3">
              <ItemProvenanceTag item={item} />
            </span>
          </div>
          <p className="mt-6 max-w-[65ch] whitespace-pre-wrap break-words text-pretty text-on-surface">
            {item.description || "The owner hasn't described this item."}
          </p>
          <Facts item={item} campus={campus} signedIn={!!user} />
        </div>

        {access === "owner" ? (
          <OwnListing item={item} />
        ) : access === "closed" ? (
          <ClosedListing item={item} />
        ) : (
          <Booking item={item} access={access} onOutdated={() => refetch()} />
        )}
      </div>
    </>
  );
}

function listedBy(item: Item) {
  return item.ownerType === "PLATFORM" ? "UniShare" : (item.owner?.fullName ?? "a UniShare member");
}

function Facts({
  item,
  campus,
  signedIn,
}: {
  item: Item;
  campus: string | null;
  signedIn: boolean;
}) {
  return (
    <dl className="mt-8 border-t border-outline text-body-sm *:grid *:gap-x-6 *:gap-y-0.5 *:border-b *:border-outline *:py-3 sm:*:grid-cols-[10rem_1fr] [&_dt]:text-on-surface-variant">
      <div>
        <dt>Campus</dt>
        <dd>{campus ?? "Not set"}</dd>
      </div>
      <div>
        <dt>Meeting point</dt>
        <dd className="min-w-0 break-words">
          {item.meetingPoint ||
            (signedIn ? (
              "The owner hasn't set one yet"
            ) : (
              <>
                <Link href={signInHref(item.id)}>Sign in</Link> to see where you meet
              </>
            ))}
        </dd>
      </div>
      <div>
        <dt>Owner</dt>
        <dd className="min-w-0 break-words">{listedBy(item)}</dd>
      </div>
      <div>
        <dt>Category</dt>
        <dd>{item.category}</dd>
      </div>
    </dl>
  );
}

function OwnListing({ item }: { item: Item }) {
  const taken = item.unavailable ?? [];
  return (
    <>
      <section aria-labelledby="own-listing">
        <Price item={item} own />
        <div className="mt-6 border-t border-outline pt-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h2 id="own-listing">Your listing</h2>
            <StatusLabel {...listingStatus(item.listingStatus)} />
          </div>
          <p className="mt-1 text-body-sm text-on-surface-variant">
            {LISTING_MEANING[item.listingStatus]}
          </p>
        </div>
      </section>
      <ActionBar amount={formatMoney(item.pricePerDay)} note="a day">
        <Link href={`/items/${item.id}/edit`} className={buttonVariants({ size: "lg" })}>
          Edit listing
        </Link>
      </ActionBar>
      <section aria-labelledby="taken-days" className="border-t border-outline pt-6">
        <h2 id="taken-days" className="text-h3">
          Days already taken
        </h2>
        {taken.length === 0 ? (
          <p className="mt-1 text-body-sm text-on-surface-variant">
            None yet. Requests come to your dashboard, and you have 24 hours to answer each one.
          </p>
        ) : (
          <ul className="mt-3 space-y-2 text-body-sm">
            {taken.map(({ startDate, endDate }) => (
              <li key={startDate} className="flex items-center gap-3">
                <span aria-hidden="true" className="hatch h-4 w-6 border border-outline" />
                {formatDateRange(startDate, endDate)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function closedReason({ isSynthetic, listingStatus: status }: Item) {
  if (isSynthetic) {
    return {
      title: "You can't rent this one",
      description: "Real items have no “Generated” label.",
    };
  }
  if (status === "PAUSED") {
    return {
      title: "This listing is paused",
      description: "The owner isn't taking requests right now.",
    };
  }
  return {
    title: `This listing is ${listingStatus(status).label.toLowerCase()}`,
    description: LISTING_MEANING[status],
  };
}

function ClosedListing({ item }: { item: Item }) {
  return (
    <section>
      <Price item={item} />
      <EmptyState
        className="mt-6"
        {...closedReason(item)}
        action={
          <Link
            href={`${ROUTES.ITEMS}?category=${encodeURIComponent(item.category)}`}
            className={buttonVariants({ variant: "outline" })}
          >
            See more in {item.category}
          </Link>
        }
      />
    </section>
  );
}

export function ItemSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading item</span>
      <div aria-hidden="true">
        <div className="mb-8">
          <Skeleton className="mt-3 mb-5 h-5 w-28" />
          <Skeleton className="h-7.5 w-4/5 max-w-md" />
          <Skeleton className="mt-3 h-5 w-3/5 max-w-xs" />
        </div>
        <div className={LAYOUT}>
          <div className="lg:row-span-3">
            <Skeleton className="aspect-4/3 rounded-xl" />
            <Skeleton className="mt-7 h-4 w-full max-w-lg" />
            <Skeleton className="mt-3 h-4 w-2/3 max-w-sm" />
          </div>
          <div>
            <Skeleton className="h-7.5 w-40" />
            <Skeleton className="mt-3 h-10 w-full" />
            <Skeleton className="mt-12 h-6 w-32" />
            <Skeleton className="mt-6 h-80 w-full max-w-sm" />
          </div>
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
    </div>
  );
}
