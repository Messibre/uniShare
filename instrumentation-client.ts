import { reportErrorsWhenIdle, sentryIfLoaded } from "@/lib/sentry-lazy";

if (process.env.NEXT_PUBLIC_SENTRY_DSN) reportErrorsWhenIdle();

export function onRouterTransitionStart(url: string, navigationType: string) {
  sentryIfLoaded()?.captureRouterTransitionStart(url, navigationType);
}
