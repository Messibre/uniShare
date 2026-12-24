import Link from "next/link";
import { ITEM_GRID } from "@/components/items/browse";
import { ItemProvenanceTag, itemImageUrl } from "@/components/items/ItemProvenance";
import { SafeImage } from "@/components/shared/SafeImage";
import { Skeleton } from "@/components/ui/skeleton";
import { campusShortName } from "@/lib/campuses";
import { formatMoney } from "@/lib/money";
import { ROUTES } from "@/lib/utils/constants";

export type ListedItem = {
  name: string;
  category: string;
  /** Null while the owner is still typing one. */
  pricePerDay: number | null;
  campusId: string | null;
  imageUrl?: string | null;
  isSynthetic?: boolean;
  isDemo?: boolean;
};

/** An item as Browse shows it. Dates decide if it is free, so it doesn't claim to be. */
export function ItemFace({ item, eager }: { item: ListedItem; eager?: boolean }) {
  return (
    <>
      <div className="relative aspect-square overflow-hidden rounded-xl bg-surface-container">
        <SafeImage
          sizes="(min-width: 80rem) 300px, (min-width: 64rem) 24vw, (min-width: 48rem) 32vw, 48vw"
          src={itemImageUrl(item)}
          alt=""
          category={item.category}
          loading={eager ? "eager" : "lazy"}
          className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-103"
        />
        <span className="absolute top-2 left-2">
          <ItemProvenanceTag item={item} />
        </span>
      </div>
      <h2 className="mt-3 text-label-md tracking-normal text-on-surface group-hover:underline group-hover:underline-offset-4">
        {item.name}
      </h2>
      <p className="mt-0.5 truncate text-body-sm text-on-surface-variant">
        {campusShortName(item.campusId)}
      </p>
      <p className="mt-1 text-body-sm tabular text-on-surface">
        {item.pricePerDay !== null && (
          <>
            <span className="font-semibold">{formatMoney(item.pricePerDay)}</span> a day
          </>
        )}
      </p>
    </>
  );
}

export function ItemCard({ item, eager }: { item: ListedItem & { id: string }; eager?: boolean }) {
  return (
    <Link
      href={ROUTES.ITEM_DETAIL(item.id)}
      className="group block rounded-xl text-on-surface hover:no-underline"
    >
      <ItemFace item={item} eager={eager} />
    </Link>
  );
}

function ItemCardSkeleton() {
  return (
    <div>
      <Skeleton className="aspect-square rounded-xl" />
      <Skeleton className="mt-3 h-4.5 w-4/5" />
      <Skeleton className="mt-1.5 h-4.5 w-3/5" />
      <Skeleton className="mt-1.5 h-4.5 w-2/5" />
    </div>
  );
}

export function ItemGridSkeleton() {
  return (
    <div aria-hidden="true" className={ITEM_GRID}>
      {Array.from({ length: 8 }, (_, i) => (
        <ItemCardSkeleton key={i} />
      ))}
    </div>
  );
}
