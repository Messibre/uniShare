type SentryBrowser = typeof import("./sentry-browser");

let loading: Promise<SentryBrowser> | undefined;
let loaded: SentryBrowser | undefined;

/** Error reporting, fetched once and apart from the page's own scripts. */
export function loadSentry(): Promise<SentryBrowser> {
  loading ??= import("./sentry-browser").then((sentry) => (loaded = sentry));
  return loading;
}

/** Null until it has arrived. */
export const sentryIfLoaded = () => loaded ?? null;

/**
 * Loads error reporting once the page is ready. What breaks before then is
 * kept and reported on arrival.
 */
export function reportErrorsWhenIdle() {
  const early: unknown[] = [];
  const onError = (event: ErrorEvent) => early.push(event.error ?? event.message);
  const onRejection = (event: PromiseRejectionEvent) => early.push(event.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);

  const start = () =>
    loadSentry()
      .then(({ captureException }) => {
        for (const error of early) captureException(error);
      })
      .catch(() => {
        // Offline or blocked. The page itself does not need it.
      })
      .finally(() => {
        window.removeEventListener("error", onError);
        window.removeEventListener("unhandledrejection", onRejection);
      });
  const whenIdle = () =>
    // Safari has no requestIdleCallback.
    "requestIdleCallback" in window
      ? window.requestIdleCallback(start, { timeout: 4000 })
      : setTimeout(start, 1500);

  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}
