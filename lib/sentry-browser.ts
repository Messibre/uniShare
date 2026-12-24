import { captureException, captureRouterTransitionStart, init } from "@sentry/nextjs";
import { scrubSentryEvent } from "@/lib/sentry-scrub";

// Large, so nothing may import this file directly: see lib/sentry-lazy.ts.
init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
  enabled: !!process.env.NEXT_PUBLIC_SENTRY_DSN,
  sendDefaultPii: false,
  beforeSend: scrubSentryEvent,
});

export { captureException, captureRouterTransitionStart };
