// Shared by the server page, its loading state and the client list, so it can
// not live in a "use client" file.

import { campusName, isCampusId } from "@/lib/campuses";

export type Filters = { search: string; category: string; campus: string };

export const PAGE_SIZE = 12;

export const ITEM_GRID =
  "grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 lg:grid-cols-4 lg:gap-y-10";

/** The three filters sit in one frame. Hairlines, not separate boxes, divide them. */
export const FILTER_BAR =
  "grid grid-cols-2 rounded-md border border-input bg-surface-container-lowest md:grid-cols-[minmax(0,1fr)_12rem_17rem]";
export const SEARCH_CELL =
  "relative col-span-2 border-b border-outline md:col-span-1 md:border-b-0";
export const CATEGORY_CELL = "min-w-0 border-r border-outline md:border-l";

/** The filters an address asks for. An unknown campus is dropped, as the API does. */
export function readFilters(get: (key: string) => string | null | undefined): Filters {
  const campus = get("campus");
  return {
    search: get("search")?.trim() ?? "",
    category: get("category") ?? "",
    campus: isCampusId(campus) ? campus : "",
  };
}

export function sameFilters(a: Filters, b: Filters) {
  return a.search === b.search && a.category === b.category && a.campus === b.campus;
}

/** "for “tripod” in Electronics at AAU Arat Kilo", or "" without filters. */
export function describeFilters({ search, category, campus }: Filters) {
  return [
    search && `for “${search}”`,
    category && `in ${category}`,
    campus && `at ${campusName(campus)}`,
  ]
    .filter(Boolean)
    .join(" ");
}
