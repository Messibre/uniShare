import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";
import { JsonLd } from "@/components/shared/JsonLd";
import { SITE_URL, SUPPORT_EMAIL } from "@/lib/site";

export const metadata: Metadata = {
  description:
    "Rent cameras, calculators, furniture, and event kit at campuses in Addis Ababa. Browse without an account.",
};

const ORGANIZATION = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "UniShare",
      url: SITE_URL,
      logo: `${SITE_URL}/icon-512.png`,
      email: SUPPORT_EMAIL,
      areaServed: { "@type": "City", name: "Addis Ababa" },
    },
    {
      "@type": "WebSite",
      name: "UniShare",
      url: SITE_URL,
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ],
};

// Signed-in visitors never get here: proxy.ts sends them to their dashboard.
export default function RootPage() {
  return (
    <>
      <JsonLd data={ORGANIZATION} />
      <LandingPage />
    </>
  );
}
