import { cacheLife } from "next/cache";
import prisma from "@/lib/prisma";
import { getItems } from "@/lib/items";
import { logger } from "@/lib/logger";

/** A few real listings for the landing page, or null. Generated test items never show. */
export async function getLandingItems() {
  "use cache";
  let items;
  try {
    ({ items } = await getItems({ limit: 24 }));
  } catch (error) {
    return failed(error);
  }
  cacheLife("minutes");
  return items
    .filter((item) => !item.isSynthetic && item.imageUrl)
    .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured))
    .slice(0, 4)
    .map(({ id, name, imageUrl, category, campusId, pricePerDay, isDemo }) => ({
      id,
      name,
      imageUrl,
      category,
      campusId,
      pricePerDay,
      isDemo,
    }));
}

/** Published listings per campus, without generated test items, or null. */
export async function getCampusCounts(): Promise<Record<string, number> | null> {
  "use cache";
  let rows;
  try {
    rows = await prisma.item.groupBy({
      by: ["campusId"],
      where: { listingStatus: "PUBLISHED", isSynthetic: false },
      _count: true,
    });
  } catch (error) {
    return failed(error);
  }
  cacheLife("minutes");
  return Object.fromEntries(rows.map((row) => [row.campusId ?? "", row._count]));
}

/**
 * The landing page still works when the database doesn't. This has to happen
 * inside the cached function, or the error would stop the build. "seconds" is
 * too short to be saved with the page, so the next visit tries again.
 */
function failed(error: unknown) {
  cacheLife("seconds");
  logger.error({ err: error }, "Landing data failed to load");
  return null;
}
