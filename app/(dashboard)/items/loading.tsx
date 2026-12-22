import { CATEGORY_CELL, FILTER_BAR, SEARCH_CELL } from "@/components/items/browse";
import { BrowseHeader } from "@/components/items/BrowseHeader";
import { ItemGridSkeleton } from "@/components/items/ItemCard";
import { Skeleton } from "@/components/ui/skeleton";

export default function ItemsLoading() {
  return (
    <>
      <BrowseHeader />
      <div role="status">
        <span className="sr-only">Loading listings</span>
        <div aria-hidden="true" className={FILTER_BAR}>
          <div className={`${SEARCH_CELL} h-12 px-3.5 py-4`}>
            <Skeleton className="h-4 w-44" />
          </div>
          <div className={`${CATEGORY_CELL} h-12 px-3 py-4`}>
            <Skeleton className="h-4 w-24" />
          </div>
          <div className="h-12 px-3 py-4">
            <Skeleton className="h-4 w-24" />
          </div>
        </div>
        <div className="mt-4 mb-5 flex h-11 items-center">
          <Skeleton className="h-4 w-20" />
        </div>
        <ItemGridSkeleton />
      </div>
    </>
  );
}
