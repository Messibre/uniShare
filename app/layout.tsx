import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { SiteAnalytics } from "@/components/shared/SiteAnalytics";
import { SITE_URL } from "@/lib/site";
import { SkipLink } from "@/components/shared/SkipLink";
import "sonner/dist/styles.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

// Dates, times and references only.
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
  preload: false,
});

const APP_NAME = "UniShare";
const APP_DESCRIPTION =
  "Rent and list campus gear by the day in Addis Ababa. Meet on campus, pay through Chapa.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${APP_NAME}: rent campus gear in Addis Ababa`,
    template: `%s | ${APP_NAME}`,
  },
  description: APP_DESCRIPTION,
  applicationName: APP_NAME,
  // Relative to the page being shown, without its query: a filtered or shared
  // link counts as the same page.
  alternates: { canonical: "./" },
  // No title or description here: each page's own are used for its share card.
  // The picture comes from opengraph-image.tsx and twitter-image.tsx.
  openGraph: { type: "website", siteName: APP_NAME, locale: "en_ET", url: "./" },
  twitter: { card: "summary_large_image" },
  robots: {
    index: true,
    follow: true,
    googleBot: { "max-video-preview": -1, "max-image-preview": "large", "max-snippet": -1 },
  },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION
      ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION }
      : undefined,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafaf9" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0b" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${geistMono.variable}`}>
      <body className="font-sans">
        <SkipLink />
        <Providers>{children}</Providers>
        <SiteAnalytics />
      </body>
    </html>
  );
}
