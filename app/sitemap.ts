import type { MetadataRoute } from "next";
import prisma from "@/lib/prisma";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.APP_BASE_URL || "http://localhost:3000";

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/items`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/login`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/register`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];

  // Curated items only: generated test items must not reach search engines.
  const items = await prisma.item.findMany({
    where: { status: "AVAILABLE", listingStatus: "PUBLISHED", isSynthetic: false },
    select: { id: true, updatedAt: true },
    take: 10000, // Safety limit
  });

  const itemRoutes: MetadataRoute.Sitemap = items.map((item: { id: string; updatedAt: Date }) => ({
    url: `${baseUrl}/items/${item.id}`,
    lastModified: item.updatedAt,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  return [...staticRoutes, ...itemRoutes];
}
