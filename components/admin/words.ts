// Small wording helpers shared by the admin pages.

/** "1 refund", "1,204 refunds". */
export function count(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

/** How long ago: "4 min", "5 h", "3 days". */
export function elapsed(from: string | Date, now = Date.now()) {
  const minutes = Math.max(1, Math.floor((now - new Date(from).getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h`;
  return `${Math.floor(minutes / (24 * 60))} days`;
}

/** What to tell the admin when a request fails: the server's reason if it gave one. */
export function failure(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}
