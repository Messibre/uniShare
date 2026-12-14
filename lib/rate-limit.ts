import { NextRequest } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { logger } from "./logger";

type LimitResult = {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
};

interface Limiter {
  limit(identifier: string): Promise<LimitResult>;
}

// ─── In-memory fixed window (development / test only) ───
// Counts per process, so it does not protect a multi-instance deployment.
function createMemoryLimiter(tokens: number, windowMs: number): Limiter {
  const windows = new Map<string, { count: number; reset: number }>();
  return {
    async limit(identifier) {
      const now = Date.now();
      let entry = windows.get(identifier);
      if (!entry || now >= entry.reset) {
        entry = { count: 0, reset: now + windowMs };
        windows.set(identifier, entry);
      }
      entry.count += 1;
      if (windows.size > 1000) {
        for (const [key, value] of windows) {
          if (now >= value.reset) windows.delete(key);
        }
      }
      return {
        success: entry.count <= tokens,
        limit: tokens,
        remaining: Math.max(0, tokens - entry.count),
        reset: entry.reset,
      };
    },
  };
}

/**
 * The caller's IP for rate limiting. The first x-forwarded-for hop is set by
 * the client, so anyone could rotate it to dodge a limit. Vercel sets
 * x-real-ip itself, so on Vercel only that header counts.
 */
export function getClientIp(req: NextRequest): string {
  const platformIp = req.headers.get("x-real-ip")?.trim();
  if (process.env.VERCEL) return platformIp || "anonymous";
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    platformIp ||
    "anonymous"
  );
}

// ─── Rate limiter factory ───
export function createRateLimiter(
  tokens: number,
  windowSeconds: number,
  prefix?: string,
): Limiter {
  const isDev =
    process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
  const hasUpstash =
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!isDev && !hasUpstash) {
    throw new Error(
      "Production environment requires Upstash Redis. " +
        "Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in your environment variables.",
    );
  }

  if (!hasUpstash) {
    logger.warn(
      { prefix },
      "[DEV] Rate limiting using in-memory store. Not suitable for production.",
    );
    return createMemoryLimiter(tokens, windowSeconds * 1000);
  }

  const redis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL!,
    token: process.env.UPSTASH_REDIS_REST_TOKEN!,
  });
  return new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(tokens, `${windowSeconds}s`),
    prefix,
  });
}

// ─── Main rate limit function for middleware ───
// One instance for the process. A new one per request would open a new
// Upstash client each time, and in dev would reset the in-memory count, so
// nothing was ever limited.
let generalLimiter: Limiter | null = null;

function getGeneralLimiter() {
  generalLimiter ??= createRateLimiter(100, 60);
  return generalLimiter;
}

export async function rateLimit(req: NextRequest) {
  const limiter = getGeneralLimiter();
  const ip = getClientIp(req);

  const { success, limit, remaining, reset } = await limiter.limit(ip);

  return {
    success,
    limit,
    remaining,
    reset,
    headers: {
      "X-RateLimit-Limit": String(limit),
      "X-RateLimit-Remaining": String(remaining),
      "X-RateLimit-Reset": String(Math.ceil(reset / 1000)),
    },
  };
}

// ─── Stricter limiter for auth endpoints (brute-force protection) ───
// Reuse a single instance so we don't recreate the Upstash client per request.
let authLimiter: Limiter | null = null;

function getAuthLimiter() {
  authLimiter ??= createRateLimiter(10, 60, "ratelimit:auth");
  return authLimiter;
}

export async function authRateLimit(req: NextRequest) {
  const limiter = getAuthLimiter();
  const ip = getClientIp(req);

  const { success, limit, remaining, reset } = await limiter.limit(
    `auth:${ip}`,
  );

  return {
    success,
    limit,
    remaining,
    reset,
    headers: {
      "X-RateLimit-Limit": String(limit),
      "X-RateLimit-Remaining": String(remaining),
      "X-RateLimit-Reset": String(Math.ceil(reset / 1000)),
    },
  };
}

// ─── Per-user upload limit ───
let uploadLimiter: Limiter | null = null;

let loginEmailLimiter: Limiter | undefined;

/**
 * Login attempts per account, on top of the per-IP auth limit, so spreading
 * a password guess across many IPs does not help. 10 per 15 minutes.
 */
export async function loginEmailRateLimit(email: string) {
  loginEmailLimiter ??= createRateLimiter(10, 15 * 60, "ratelimit:login-email");
  return loginEmailLimiter.limit(`login:${email}`);
}

export async function uploadRateLimit(userId: string) {
  uploadLimiter ??= createRateLimiter(20, 60 * 60, "ratelimit:upload");
  return uploadLimiter.limit(`upload:${userId}`);
}
