import type { NextRequest } from "next/server";

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function originOf(url: string | undefined) {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * CSRF backstop on top of sameSite=lax cookies. Browsers send Origin (and
 * Sec-Fetch-Site) on every cross-origin POST, so a mutation whose Origin is
 * not the app is refused. A call with neither header comes from a server,
 * such as Chapa's webhook, which holds no user cookie, so it passes.
 */
export function isCrossSiteMutation(req: NextRequest) {
  if (!MUTATING.has(req.method)) return false;
  if (req.headers.get("sec-fetch-site") === "cross-site") return true;

  const origin = req.headers.get("origin");
  if (origin === null) return false;

  const allowed = new Set(
    [req.nextUrl.origin, originOf(process.env.APP_BASE_URL)].filter(Boolean),
  );
  return !allowed.has(originOf(origin));
}
