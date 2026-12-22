"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { analyticsUrl } from "@/lib/analytics-url";

/** Vercel Analytics and Speed Insights, without secrets in the addresses. */
export function SiteAnalytics() {
  return (
    <>
      <Analytics beforeSend={(event) => ({ ...event, url: analyticsUrl(event.url) })} />
      <SpeedInsights beforeSend={(event) => ({ ...event, url: analyticsUrl(event.url) })} />
    </>
  );
}
