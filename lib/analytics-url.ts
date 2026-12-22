/** Campaign tags are the only part of a query worth counting. */
const KEEP = /^utm_/;

/**
 * The address as analytics may store it. A reset link's token can still open
 * an account, and searches or payment references say what one person did.
 */
export function analyticsUrl(raw: string): string {
  const url = new URL(raw);
  url.pathname = url.pathname.replace(/^\/reset-password\/.+/, "/reset-password/[token]");
  for (const name of [...url.searchParams.keys()]) {
    if (!KEEP.test(name)) url.searchParams.delete(name);
  }
  url.hash = "";
  return url.toString();
}
