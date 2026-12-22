import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifyAccessTokenEdge } from "@/lib/auth-edge";
import { rateLimit, authRateLimit } from "@/lib/rate-limit";
import { createRequestLogger } from "@/lib/logger";
import { isCrossSiteMutation } from "@/lib/origin-check";

const PUBLIC_ROUTES_EXACT = [
  "/",
  "/items",
  "/login",
  "/register",
  "/forgot-password",
  "/about",
  "/privacy",
  "/terms",
];

// Public API routes (with regex support)
const PUBLIC_ROUTES_REGEX = [
  "/api/v1/auth/(.*)",
  "/api/v1/payments/webhook",
  "/api/v1/payments/callback",
  // Checks the session itself, so a session that ran out on Fayda gets a login redirect.
  "/api/v1/identity/fayda/callback",
  // Checks CRON_SECRET itself.
  "/api/v1/cron/(.*)",
  "/api/payments/webhook",
  "/api/health",
];

// Auth endpoints that need stricter, brute-force rate limiting
const AUTH_RATE_LIMITED_REGEX = /^\/api\/v1\/auth\/(login|register|forgot-password)$/;

// Routes where GET is public, but other methods are protected (API only)
const PUBLIC_GET_ROUTES = ["/api/v1/items"];

export const config = {
  matcher: [
    // monitoring$ is the Sentry tunnel (next.config tunnelRoute): its POSTs
    // carry no session and must not be redirected to /login.
    "/((?!_next/static|_next/image|favicon.ico|monitoring$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$|opengraph-image|twitter-image|sitemap|robots|manifest\\.webmanifest$).*)",
    "/api/admin/:path*",
  ],
};

// Pages that need a session. Any other page path is public or does not exist,
// and a wrong address should get the 404 page, not the sign-in form.
// tests/lib/proxy-pages.test.ts fails when a new page is in neither list.
const PROTECTED_PAGE_PREFIXES = [
  "/admin",
  "/dashboard",
  "/items",
  "/profile",
  "/rentals",
  "/settings",
];

function isUnknownPage(rawPath: string): boolean {
  let path: string;
  try {
    // "/%64ashboard" opens the dashboard, so it needs a session too.
    path = decodeURIComponent(rawPath);
  } catch {
    return false;
  }
  return (
    !path.startsWith("/api") &&
    !PROTECTED_PAGE_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))
  );
}

/**
 * Check if a path is publicly accessible (no authentication required)
 */
function isPublicPath(path: string): boolean {
  if (PUBLIC_ROUTES_EXACT.includes(path)) {
    return true;
  }

  for (const pattern of PUBLIC_ROUTES_REGEX) {
    if (new RegExp(`^${pattern}$`).test(path)) {
      return true;
    }
  }

  // The emailed link has to open without a session.
  if (path.startsWith("/reset-password/")) return true;

  if (path.startsWith("/items/")) {
    const rest = path.replace("/items/", "");
    if (rest === "create" || rest.startsWith("edit") || rest.endsWith("/edit")) {
      return false;
    }
    return true;
  }

  return false;
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const method = request.method;
  const logger = createRequestLogger(request);

  logger.info({ type: "request_start" }, `Incoming ${method} ${path}`);

  if (path.startsWith("/api/")) {
    if (isCrossSiteMutation(request)) {
      logger.warn({ type: "cross_site_blocked" }, `Cross-site ${method} ${path}`);
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { success, headers } = await rateLimit(request);
    if (!success) {
      logger.warn(
        { type: "rate_limit_exceeded" },
        `Rate limit exceeded for ${path}`,
      );
      return NextResponse.json(
        { error: "Too many requests, please try again later." },
        { status: 429, headers },
      );
    }

    // Stricter brute-force protection for auth endpoints
    if (AUTH_RATE_LIMITED_REGEX.test(path)) {
      const auth = await authRateLimit(request);
      if (!auth.success) {
        logger.warn(
          { type: "auth_rate_limit_exceeded" },
          `Auth rate limit exceeded for ${path}`,
        );
        return NextResponse.json(
          {
            error:
              "Too many attempts. Please wait a minute before trying again.",
          },
          { status: 429, headers: auth.headers },
        );
      }
    }
  }

  // The landing page is static, so it cannot look at the session itself.
  if (path === "/") {
    const token = request.cookies.get("accessToken")?.value;
    const signedIn = token && (await verifyAccessTokenEdge(token).catch(() => null));
    if (signedIn) return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  if (isPublicPath(path) || isUnknownPage(path)) {
    return NextResponse.next();
  }

  if (
    PUBLIC_GET_ROUTES.some((route) => path.startsWith(route)) &&
    method === "GET"
  ) {
    return NextResponse.next();
  }

  const accessToken = request.cookies.get("accessToken")?.value;

  if (!accessToken) {
    logger.warn({ type: "auth_failed" }, `Missing token for ${path}`);
    return handleUnauthorized(request);
  }

  try {
    const payload = await verifyAccessTokenEdge(accessToken);

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-user-id", payload.userId);
    requestHeaders.set("x-user-role", payload.role);

    logger.info(
      { type: "auth_success", userId: payload.userId },
      `Authenticated ${path}`,
    );
    return NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
  } catch (error) {
    logger.error(
      { type: "auth_error", error: String(error) },
      `Auth failed for ${path}`,
    );
    return handleUnauthorized(request);
  }
}

function handleUnauthorized(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Unauthorized – please log in" },
      { status: 401 },
    );
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set(
    "redirect",
    request.nextUrl.pathname + request.nextUrl.search,
  );
  return NextResponse.redirect(loginUrl);
}
