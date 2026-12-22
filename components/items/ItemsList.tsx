"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { useBrowseItems, type ItemsPage } from "@/lib/hooks/useItems";
import { ITEM_CATEGORIES } from "@/lib/utils/constants";
import { formatMoney } from "@/lib/money";
import { campusName } from "@/lib/campuses";
import { CampusSelect } from "@/components/items/CampusSelect";
import { Badge } from "@/components/ui/badge";
import { SafeImage } from "@/components/shared/SafeImage";
import {
  ItemProvenanceTag,
  itemImageUrl,
  itemTotalLabel,
} from "@/components/items/ItemProvenance";

interface ItemsListProps {
  // Prisma rows from the server render, not yet in the API's JSON shape.
  initialData: Omit<ItemsPage, "items"> & { items: any[] };
}

export function ItemsList({ initialData }: ItemsListProps) {
  const searchParams = useSearchParams();
  const router = useRouter();

  const search = searchParams?.get("search") || "";
  const category = searchParams?.get("category") || "";
  const campus = searchParams?.get("campus") || "";

  // Controlled search field, kept in sync with the URL so browser back/forward
  // and filter chips stay consistent with what's typed.
  const [searchInput, setSearchInput] = useState(search);
  const inputRef = useRef<HTMLInputElement>(null);
  // Last search value this component pushed to (or read from) the URL, so the
  // URL -> input sync never overwrites text typed while a debounce is pending.
  const lastPushed = useRef(search);

  useEffect(() => {
    if (search === lastPushed.current) return;
    lastPushed.current = search;
    setSearchInput(search);
  }, [search]);

  const hasFilters = Boolean(search || category || campus);

  // The server-rendered payload only describes the unfiltered first page.
  // Seeding it into every query key would mark filtered results as fresh and
  // skip the network fetch, so search/category changes would never update.
  const { data, isFetching, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useBrowseItems(
      {
        search: search || undefined,
        category: category || undefined,
        campus: campus || undefined,
        limit: 12,
      },
      { initialPage: hasFilters ? undefined : initialData },
    );

  const items = data?.pages.flatMap((page) => page.items) ?? [];
  const total = data?.pages[0]?.total ?? 0;
  const totalCapped = data?.pages[0]?.totalCapped ?? false;
  const curated = data?.pages[0]?.curated;
  // Loading more keeps the current cards in place; only a filter change dims them.
  const isRefreshing = isFetching && !isFetchingNextPage;

  const updateFilters = (
    updates: Record<string, string | undefined>,
    options: { replace?: boolean } = {},
  ) => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");
    Object.entries(updates).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        params.set(key, String(value));
      } else {
        params.delete(key);
      }
    });
    const href = `/items${params.toString() ? `?${params.toString()}` : ""}`;
    if (options.replace) {
      router.replace(href, { scroll: false });
    } else {
      router.push(href);
    }
  };

  const updateFiltersRef = useRef(updateFilters);
  useEffect(() => {
    updateFiltersRef.current = updateFilters;
  });

  // Search as you type, debounced so each keystroke doesn't hit the API.
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === lastPushed.current) return;

    const timeout = setTimeout(() => {
      lastPushed.current = trimmed;
      updateFiltersRef.current(
        { search: trimmed || undefined },
        { replace: true },
      );
    }, 400);
    return () => clearTimeout(timeout);
  }, [searchInput]);

  // Ctrl/Cmd+K focuses the search field from anywhere on the page.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const submitSearch = () => {
    const trimmed = searchInput.trim();
    lastPushed.current = trimmed;
    updateFilters({ search: trimmed || undefined });
  };

  const clearSearch = () => {
    setSearchInput("");
    lastPushed.current = "";
    if (search) updateFilters({ search: undefined });
    inputRef.current?.focus();
  };

  const clearAll = () => {
    setSearchInput("");
    lastPushed.current = "";
    router.push("/items");
  };

  return (
    <div className="space-y-6">
      {/* Search */}
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant"
        />
        <label htmlFor="item-search" className="sr-only">
          Search items
        </label>
        <input
          ref={inputRef}
          id="item-search"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-keyshortcuts="Control+K Meta+K"
          placeholder="Search items by name…  (Ctrl K)"
          className="w-full rounded-full border border-outline bg-surface-container-low py-2.5 pl-10 pr-10 text-body-md text-on-surface outline-none transition-colors placeholder:text-on-surface-variant focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              submitSearch();
            } else if (e.key === "Escape" && searchInput) {
              clearSearch();
            }
          }}
        />
        {searchInput && (
          <button
            type="button"
            onClick={clearSearch}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface focus-visible:ring-2 focus-visible:ring-primary/40"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Category quick-filter pills — single, visible category filter */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        <button
          type="button"
          onClick={() => updateFilters({ category: undefined })}
          aria-pressed={!category}
          className={`shrink-0 rounded-full border px-4 py-1.5 text-label-md font-medium transition-colors ${
            !category
              ? "border-primary bg-primary text-on-primary"
              : "border-outline-variant bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
          }`}
        >
          All
        </button>
        {ITEM_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => updateFilters({ category: cat })}
            aria-pressed={category === cat}
            className={`shrink-0 rounded-full border px-4 py-1.5 text-label-md font-medium transition-colors ${
              category === cat
                ? "border-primary bg-primary text-on-primary"
                : "border-outline-variant bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <label
          htmlFor="campus-filter"
          className="text-body-sm text-on-surface-variant"
        >
          Campus
        </label>
        <CampusSelect
          id="campus-filter"
          value={campus}
          onChange={(value) => updateFilters({ campus: value || undefined })}
          allLabel="All campuses"
        />
      </div>

      {/* Result summary + active filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm text-on-surface-variant" aria-live="polite">
          {isRefreshing ? (
            "Loading…"
          ) : (
            <>
              <span className="font-medium text-on-surface">
                {itemTotalLabel({ total, totalCapped, curated })}
              </span>
              {search && (
                <>
                  {" "}
                  for <span className="text-on-surface">&ldquo;{search}&rdquo;</span>
                </>
              )}
              {category && (
                <>
                  {" "}
                  in <span className="text-on-surface">{category}</span>
                </>
              )}
              {campusName(campus) && (
                <>
                  {" "}
                  at <span className="text-on-surface">{campusName(campus)}</span>
                </>
              )}
            </>
          )}
        </p>
        {hasFilters && (
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-label-md font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <X className="h-3.5 w-3.5" />
            Clear filters
          </button>
        )}
      </div>

      {/* Grid */}
      {items.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-outline-variant py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container-high">
            <Search className="h-5 w-5 text-on-surface-variant" />
          </div>
          <p className="mt-4 text-body-lg font-medium text-on-surface">
            No items found
          </p>
          <p className="mt-1 text-body-sm text-on-surface-variant">
            Try a different search or category.
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={clearAll}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-label-md font-medium text-on-primary transition-colors hover:bg-primary/90"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div
          aria-busy={isRefreshing}
          className={`grid grid-cols-1 gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${
            isRefreshing ? "opacity-60" : ""
          }`}
        >
          {items.map((item) => (
            <Link
              key={item.id}
              href={`/items/${item.id}`}
              className="group overflow-hidden rounded-xl border border-outline-variant bg-surface transition-shadow duration-200 hover:shadow-[var(--shadow-level-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <div className="relative h-48 bg-surface-container-high">
                {itemImageUrl(item) ? (
                  <SafeImage
                    src={itemImageUrl(item)!}
                    alt={item.name}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-surface-container text-on-surface-variant">
                    <span className="text-body-sm">No image</span>
                  </div>
                )}
                <div className="absolute left-2 top-2">
                  <ItemProvenanceTag item={item} />
                </div>
                <div className="absolute right-2 top-2">
                  <Badge
                    className={`${
                      item.listingStatus === "PUBLISHED"
                        ? "border-primary-container/20 bg-primary-container/15 text-primary-container"
                        : "border-outline/50 bg-on-surface-variant/10 text-on-surface-variant"
                    } backdrop-blur-sm`}
                  >
                    {item.listingStatus === "PUBLISHED" ? "Available" : item.listingStatus}
                  </Badge>
                </div>
              </div>
              <div className="space-y-1 p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-body-md font-semibold text-on-surface line-clamp-1">
                    {item.name}
                  </h3>
                </div>
                <Badge
                  variant="secondary"
                  className="bg-surface-container-high text-label-sm"
                >
                  {item.category}
                </Badge>
                <p className="mt-1 text-body-sm text-on-surface-variant line-clamp-2">
                  {item.description || "No description"}
                </p>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-h3 font-h3 text-on-surface">
                    {formatMoney(item.pricePerDay)}
                    <span className="text-body-sm font-normal text-on-surface-variant">
                      /day
                    </span>
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {hasNextPage && (
        <div className="flex justify-center pt-4">
          <button
            type="button"
            className="rounded-full border border-outline px-6 py-2 text-label-md text-on-surface-variant transition-colors hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-50"
            disabled={isFetchingNextPage}
            onClick={() => fetchNextPage()}
          >
            {isFetchingNextPage ? "Loading…" : "Load more"}
          </button>
        </div>
      )}
    </div>
  );
}
