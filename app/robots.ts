import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// One rule for everyone: search engines and AI agents may read the public
// pages. Nothing here is protection; the pages below need a session anyway.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/admin",
        "/dashboard",
        "/items/create",
        "/items/*/edit",
        "/profile",
        "/rentals/",
        "/reset-password/",
        "/settings",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
