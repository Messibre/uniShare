// Server-side paging for the admin lists. A page is `limit` rows in a fixed
// order, and the next page starts after the last row's id. No list ever loads
// a whole table: platform items alone are 500k rows.

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export type SortDir = "asc" | "desc";

export type ListParams<F extends string> = {
  search?: string;
  sortField: F;
  sortDir: SortDir;
  cursor?: string;
  limit: number;
};

/** Reads ?search, ?sort=field:dir, ?cursor and ?limit. Unknown sorts fall back. */
export function parseListParams<F extends string>(
  url: URL,
  sortFields: readonly F[],
  fallback: F,
): ListParams<F> {
  const [field, dir] = (url.searchParams.get("sort") ?? "").split(":");
  const limit = parseInt(url.searchParams.get("limit") ?? "", 10);
  return {
    search: url.searchParams.get("search")?.trim() || undefined,
    sortField: sortFields.find((f) => f === field) ?? fallback,
    sortDir: dir === "asc" ? "asc" : "desc",
    cursor: url.searchParams.get("cursor") || undefined,
    limit: limit > 0 ? Math.min(limit, MAX_LIMIT) : DEFAULT_LIMIT,
  };
}

/** findMany arguments for one page. The id breaks ties so no row repeats or goes missing. */
export function pageQuery<F extends string>(params: ListParams<F>) {
  return {
    orderBy: [
      { [params.sortField]: params.sortDir },
      { id: params.sortDir },
    ] as { [key: string]: SortDir }[],
    // One extra row says whether another page exists.
    take: params.limit + 1,
    ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
  };
}

export function toPage<T extends { id: string }>(rows: T[], limit: number) {
  const page = rows.slice(0, limit);
  return {
    page,
    nextCursor: rows.length > limit ? page[page.length - 1].id : null,
  };
}
