import prisma from "@/lib/prisma";
import { parseMoney, toMoney } from "@/lib/money";
import { isCampusId } from "@/lib/campuses";
import type { ListingStatus, Prisma } from "@/lib/generated/prisma";

/**
 * Whether a listing takes new rental requests. It says nothing about dates:
 * the caller still checks overlapping rentals. POST /rentals must refuse a
 * request when this is false.
 */
export function isListingRequestable(item: { listingStatus: ListingStatus }) {
  return item.listingStatus === "PUBLISHED";
}

/**
 * Takes a listing off the site after its item was lost (H6): nobody can hand
 * it over again. The owner relists it if it comes back. A removed listing
 * stays removed.
 */
export async function withdrawLostListing(tx: Prisma.TransactionClient, itemId: string) {
  await tx.item.updateMany({
    where: { id: itemId, listingStatus: { in: ["PUBLISHED", "PAUSED"] } },
    data: { listingStatus: "WITHDRAWN" },
  });
}

export type GetItemsFilters = {
  search?: string | null;
  category?: string | null;
  minPrice?: string | number | null;
  maxPrice?: string | number | null;
  // Opaque token from a previous response's nextCursor.
  cursor?: string | null;
  limit?: string | number | null;
  // An unknown campus is ignored, so a stale link still shows items.
  campus?: string | null;
  // When set, scope results to a single owner and return listings of every
  // listingStatus. Left unset for the public catalog: published listings
  // only, booked or not, since dates decide availability.
  ownerId?: string | null;
};

const DEFAULT_LIMIT = 12;
// Counting stops here. An exact count over a million rows costs a full scan
// on every first page, and nobody needs more precision than "1,000+".
const TOTAL_CAP = 1000;
const MAX_LIMIT = 100;

function toPositiveInt(value: unknown, fallback: number) {
  const parsed = parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export class InvalidCursorError extends Error {
  constructor() {
    super("Invalid cursor");
  }
}

// The sort key of the last item on a page. `r` (sortRank) is only part of the
// public browse order; an owner's listing sorts by createdAt and id alone.
type Cursor = { r?: number; c: string; i: string };

function encodeCursor(cursor: Cursor) {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function decodeCursor(token: string, withRank: boolean): Cursor {
  let cursor: Cursor;
  try {
    cursor = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
  } catch {
    throw new InvalidCursorError();
  }
  const valid =
    typeof cursor?.i === "string" &&
    typeof cursor.c === "string" &&
    !Number.isNaN(Date.parse(cursor.c)) &&
    (withRank ? Number.isInteger(cursor.r) : cursor.r === undefined);
  if (!valid) throw new InvalidCursorError();
  return cursor;
}

// Rows strictly after the cursor in the listing's order. Each branch matches a
// prefix of the index, so Postgres seeks instead of scanning skipped rows.
function afterCursor({ r, c, i }: Cursor) {
  const createdAt = new Date(c);
  const tail = [
    { createdAt: { lt: createdAt } },
    { createdAt, id: { lt: i } },
  ];
  if (r === undefined) return { OR: tail };
  return {
    OR: [
      { sortRank: { gt: r } },
      ...tail.map((condition) => ({ sortRank: r, ...condition })),
    ],
  };
}

// Shared data-layer query used by both the /items server component and the
// /api/v1/items route, so the page renders directly from the database instead
// of doing a fragile server-to-server self-fetch to its own API. Returns a
// consistent { items, total, nextCursor } shape so search/filter/paging behave
// the same whether rendered on the server or refetched on the client.
export async function getItems(filters: GetItemsFilters = {}) {
  const { search, category, minPrice, maxPrice, ownerId } = filters;

  const limit = Math.min(toPositiveInt(filters.limit, DEFAULT_LIMIT), MAX_LIMIT);

  const where: any = ownerId
    ? { ownerId }
    : { listingStatus: "PUBLISHED" };

  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }

  if (category) {
    where.category = category;
  }

  if (isCampusId(filters.campus)) {
    where.campusId = filters.campus;
  }

  const min = parseMoney(minPrice);
  const max = parseMoney(maxPrice);
  if (min !== null || max !== null) {
    where.pricePerDay = {};
    if (min !== null) where.pricePerDay.gte = min;
    if (max !== null) where.pricePerDay.lte = max;
  }

  const cursor = filters.cursor
    ? decodeCursor(filters.cursor, !ownerId)
    : null;
  const listWhere = cursor ? { ...where, AND: [afterCursor(cursor)] } : where;

  // The total only feeds the "N items" summary, so it is counted once, with
  // the first page, and only up to TOTAL_CAP + 1 rows.
  // Curated items are few and sit in items_curated_idx, so their count
  // stays cheap and exact.
  const [rows, total, curated] = await Promise.all([
    prisma.item.findMany({
      where: listWhere,
      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
          },
        },
      },
      // Matches items_published_idx: curated (lower sortRank) first, then newest.
      // id breaks createdAt ties, which a bulk seed produces.
      orderBy: ownerId
        ? [{ createdAt: "desc" }, { id: "desc" }]
        : [{ sortRank: "asc" }, { createdAt: "desc" }, { id: "desc" }],
      // One extra row tells us whether another page exists.
      take: limit + 1,
      // The meeting point is for signed-in users (and the owner's own list).
      omit: ownerId ? undefined : { meetingPoint: true },
    }),
    cursor ? null : prisma.item.count({ where, take: TOTAL_CAP + 1 }),
    cursor ? null : prisma.item.count({ where: { ...where, isSynthetic: false } }),
  ]);

  // Plain numbers: the items page hands these to a client component, which
  // cannot take Decimal objects.
  const items = rows.slice(0, limit).map((item) => ({
    ...item,
    pricePerDay: toMoney(item.pricePerDay),
    deposit: item.deposit === null ? null : toMoney(item.deposit),
  }));
  const last = items[items.length - 1];
  const nextCursor =
    rows.length > limit && last
      ? encodeCursor({
          ...(ownerId ? {} : { r: last.sortRank }),
          c: last.createdAt.toISOString(),
          i: last.id,
        })
      : null;

  return {
    items,
    total: total === null ? null : Math.min(total, TOTAL_CAP),
    totalCapped: total !== null && total > TOTAL_CAP,
    curated,
    nextCursor,
  };
}
