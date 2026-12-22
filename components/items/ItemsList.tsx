"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  describeFilters,
  ITEM_GRID,
  PAGE_SIZE,
  readFilters,
  sameFilters,
  type Filters,
} from "@/components/items/browse";
import { BrowseFilters } from "@/components/items/BrowseFilters";
import { ItemCard, ItemGridSkeleton } from "@/components/items/ItemCard";
import { itemTotalLabel } from "@/components/items/ItemProvenance";
import { EmptyState, ErrorState } from "@/components/shared/States";
import { Button, buttonVariants } from "@/components/ui/button";
import { useBrowseItems, type CatalogPage } from "@/lib/hooks/useItems";
import { ROUTES } from "@/lib/utils/constants";
import { cn } from "@/lib/utils";

export function ItemsList({
  initialData,
  initialFilters,
}: {
  /** The first page, as the server read it for `initialFilters`. */
  initialData: CatalogPage;
  initialFilters: Filters;
}) {
  const searchParams = useSearchParams();
  const filters = readFilters((key) => searchParams?.get(key));
  const { search, category, campus } = filters;
  const asked = describeFilters(filters);

  const {
    data,
    isError,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useBrowseItems(
    {
      search: search || undefined,
      category: category || undefined,
      campus: campus || undefined,
      limit: PAGE_SIZE,
    },
    // The server answered for one set of filters. It says nothing about others.
    { initialPage: sameFilters(filters, initialFilters) ? initialData : undefined },
  );

  const items = data?.pages.flatMap((page) => page.items) ?? [];
  const first = data?.pages[0];
  const totalLabel = first
    ? itemTotalLabel({
        total: first.total ?? 0,
        totalCapped: first.totalCapped,
        curated: first.curated,
      })
    : "";
  // Loading more leaves the shown items alone; new filters replace them.
  const isRefreshing = isFetching && !isFetchingNextPage;

  // The list is client data, so the address changes without asking the server
  // for the page again.
  const apply = (next: Partial<Filters>, { typing = false } = {}) => {
    const params = new URLSearchParams(searchParams?.toString());
    for (const [key, value] of Object.entries(next)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const href = params.size ? `${ROUTES.ITEMS}?${params}` : ROUTES.ITEMS;
    window.history[typing ? "replaceState" : "pushState"](null, "", href);
  };
  const clearAll = () => apply({ search: "", category: "", campus: "" });

  // After "Load more", focus moves to the first new item, where the button was.
  const list = useRef<HTMLUListElement>(null);
  const focusFrom = useRef<number | null>(null);
  useEffect(() => {
    const from = focusFrom.current;
    if (from === null || items.length <= from) return;
    focusFrom.current = null;
    list.current?.children[from]?.querySelector("a")?.focus({ preventScroll: true });
  }, [items.length]);

  return (
    <>
      <BrowseFilters filters={filters} onChange={apply} />

      <div className="mt-4 mb-5 flex min-h-11 items-center justify-between gap-4">
        <p role="status" className="text-body-sm text-on-surface-variant">
          {isRefreshing
            ? "Searching…"
            : first
              ? [totalLabel, asked].filter(Boolean).join(" ")
              : null}
        </p>
        {asked && items.length > 0 && (
          <Button variant="ghost" onClick={clearAll} className="-mr-4 shrink-0">
            Clear filters
          </Button>
        )}
      </div>

      {!first ? (
        isError ? (
          <ErrorState
            titleAs="h2"
            title="The listings didn't load"
            onRetry={() => refetch()}
            retrying={isFetching}
          />
        ) : (
          <ItemGridSkeleton />
        )
      ) : items.length === 0 ? (
        asked ? (
          <EmptyState
            title={`Nothing ${asked}`}
            description="Try fewer words, or look in every category and at every campus."
            action={
              <Button variant="outline" onClick={clearAll}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="Nothing is listed yet"
            description="Items show here as soon as someone lists one. You could be the first."
            action={
              <Link href={ROUTES.CREATE_ITEM} className={buttonVariants()}>
                List an item
              </Link>
            }
          />
        )
      ) : (
        <ul
          ref={list}
          aria-busy={isRefreshing}
          className={cn(ITEM_GRID, "transition-opacity", isRefreshing && "opacity-60")}
        >
          {items.map((item, i) => (
            <li key={item.id} className="min-w-0">
              <ItemCard item={item} eager={i < 4} />
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 && (
        <div className="mt-10 flex flex-col items-start gap-3 border-t border-outline pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p role="status" className="text-body-sm tabular text-on-surface-variant">
            {isFetchNextPageError
              ? "The next items didn't load. Check your connection, then try again."
              : hasNextPage
                ? `Showing ${items.length} of ${totalLabel}`
                : "That is everything"}
          </p>
          {hasNextPage && (
            <Button
              variant="outline"
              focusableWhenDisabled
              disabled={isFetchingNextPage}
              onClick={() => {
                focusFrom.current = items.length;
                fetchNextPage();
              }}
              className="max-sm:w-full"
            >
              {isFetchingNextPage
                ? "Loading more…"
                : isFetchNextPageError
                  ? "Try again"
                  : "Load more"}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
