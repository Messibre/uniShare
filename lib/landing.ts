import { cacheLife } from "next/cache";
import prisma from "@/lib/prisma";
import { getItems } from "@/lib/items";
import { logger } from "@/lib/logger";

/** A few real listings for the landing page. Generated test items never show. */
export async function getLandingItems() {
  "use cache";
  cacheLife("minutes");
  const { items } = await getItems({ limit: 24 });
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

/** Published listings per campus, without generated test items. */
export async function getCampusCounts(): Promise<Record<string, number>> {
  "use cache";
  cacheLife("minutes");
  const rows = await prisma.item.groupBy({
    by: ["campusId"],
    where: { listingStatus: "PUBLISHED", isSynthetic: false },
    _count: true,
  });
  return Object.fromEntries(rows.map((row) => [row.campusId ?? "", row._count]));
}

/** The landing page still works when the database doesn't. */
export async function orNull<T>(load: Promise<T>): Promise<T | null> {
  try {
    return await load;
  } catch (error) {
    logger.error({ err: error }, "Landing data failed to load");
    return null;
  }
}
