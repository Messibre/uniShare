// Placeholder origin used only to see where a browser would send the value.
const ORIGIN = "http://unishare.invalid";

/**
 * Returns `value` when it is a path on this site, otherwise `fallback`.
 * Resolving with URL catches tricks a prefix check misses: browsers drop
 * tabs and newlines and read "\" as "/", so "/\t/evil.com" means
 * "//evil.com".
 */
export function safeRedirectPath(value: string | null | undefined, fallback: string) {
  if (!value?.startsWith("/")) return fallback;
  try {
    const url = new URL(value, ORIGIN);
    if (url.origin !== ORIGIN) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
