import type { ErrorEvent } from "@sentry/nextjs";

const SECRET_HEADERS = new Set(["authorization", "cookie", "set-cookie", "x-user-id"]);

/**
 * Sentry beforeSend: keeps the error and the user id, drops cookies, auth
 * headers, request bodies and the user's contact details.
 */
export function scrubSentryEvent<T extends ErrorEvent>(event: T): T {
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    if (event.request.headers) {
      event.request.headers = Object.fromEntries(
        Object.entries(event.request.headers).filter(
          ([name]) => !SECRET_HEADERS.has(name.toLowerCase()),
        ),
      );
    }
  }
  if (event.user) {
    event.user = event.user.id ? { id: event.user.id } : {};
  }
  return event;
}
