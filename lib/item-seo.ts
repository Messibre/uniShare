import type { Metadata } from "next";
import { campusName } from "@/lib/campuses";
import { formatMoney, toMoney, type Money } from "@/lib/money";
import { SITE_URL } from "@/lib/site";

export type SeoItem = {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  pricePerDay: Money;
  campusId: string | null;
  isDemo: boolean;
  isSynthetic: boolean;
  listingStatus: "PUBLISHED" | "PAUSED" | "WITHDRAWN" | "REMOVED";
};

const MAX = 160;

/** What a search result or a shared link says about an item. */
export function itemMetadata(item: SeoItem | null): Metadata {
  if (!item || item.listingStatus === "WITHDRAWN" || item.listingStatus === "REMOVED") {
    return { title: "Item", robots: { index: false, follow: false } };
  }
  const campus = campusName(item.campusId);
  const text = [
    item.isDemo && "Demo item.",
    `${formatMoney(item.pricePerDay)} a day${campus ? `, at ${campus}` : ""}.`,
    item.description?.replace(/\s+/g, " ").trim(),
  ]
    .filter(Boolean)
    .join(" ");
  const description =
    text.length > MAX ? `${text.slice(0, MAX - 1).replace(/\s+\S*$/, "")}…` : text;
  const images = item.imageUrl ? [{ url: item.imageUrl, alt: item.name }] : undefined;
  return {
    title: item.name,
    description,
    ...(item.isSynthetic && { robots: { index: false, follow: false } }),
    // A page's own openGraph replaces the site's, so it is written in full.
    ...(images && {
      openGraph: {
        type: "website",
        siteName: "UniShare",
        locale: "en_ET",
        url: `/items/${item.id}`,
        title: item.name,
        description,
        images,
      },
      twitter: { card: "summary_large_image", title: item.name, description, images },
    }),
  };
}

/**
 * Product data for search engines, for items someone can really rent. A demo
 * or generated item must never show up as a real offer.
 */
export function itemJsonLd(item: SeoItem | null) {
  if (!item || item.isDemo || item.isSynthetic || item.listingStatus !== "PUBLISHED") return null;
  const url = `${SITE_URL}/items/${item.id}`;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: item.name,
    url,
    ...(item.description && { description: item.description }),
    ...(item.imageUrl && { image: item.imageUrl }),
    offers: {
      "@type": "Offer",
      url,
      businessFunction: "http://purl.org/goodrelations/v1#LeaseOut",
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: toMoney(item.pricePerDay),
        priceCurrency: "ETB",
        unitCode: "DAY",
      },
    },
  };
}
