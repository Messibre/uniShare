import type { MetadataRoute } from "next";
import { connection } from "next/server";
import prisma from "@/lib/prisma";
import { SITE_URL } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Built on request: a listing published after the last deploy belongs here.
  await connection();

  // Curated items only: generated test items must not reach search engines.
  const items = await prisma.item.findMany({
    where: { listingStatus: "PUBLISHED", isSynthetic: false },
    select: { id: true, updatedAt: true },
    take: 10000, // Safety limit
  });

  return [
    { url: SITE_URL, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/items`, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/about`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/terms`, changeFrequency: "monthly", priority: 0.3 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "monthly", priority: 0.3 },
    ...items.map((item: { id: string; updatedAt: Date }) => ({
      url: `${SITE_URL}/items/${item.id}`,
      lastModified: item.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
