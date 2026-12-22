import { hkdfSync } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import prisma from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { createRateLimiter } from "@/lib/rate-limit";
import type { FaydaConfig, FaydaEnvironment } from "./config";
import { authorizationUrl, discover, randomToken, redeemCode, sha256 } from "./oidc";

// The PKCE verifier never touches the database. It travels in this cookie,
// encrypted with FAYDA_COOKIE_SECRET, together with the attempt id, so the
// callback must also come from the browser that started the attempt.
export const PKCE_COOKIE = "fayda_pkce";
export const PKCE_COOKIE_PATH = "/api/v1/identity/fayda";
export const ATTEMPT_TTL_SECONDS = 10 * 60;

const PROVIDER = "FAYDA";

export type CallbackOutcome = "success" | "failed" | "cancelled" | "duplicate" | "revoked";

export type CallbackParams = {
  code: string | null;
  state: string | null;
  error: string | null;
};

function cookieKey(secret: string) {
  return new Uint8Array(hkdfSync("sha256", secret, "", "unishare fayda pkce cookie", 32));
}

let limiter: ReturnType<typeof createRateLimiter> | null = null;

/** Start and callback share one budget per user: 20 per 10 minutes. */
export async function faydaRateLimit(userId: string) {
  limiter ??= createRateLimiter(20, 10 * 60, "ratelimit:fayda");
  const { success } = await limiter.limit(`fayda:${userId}`);
  return success;
}

/** FAY-15: an admin removed this user's verification, and only an admin can restore it. */
export async function isVerificationRevoked(userId: string) {
  const user = await prisma.endUser.findUnique({
    where: { id: userId },
    select: { verificationRevokedAt: true },
  });
  return user?.verificationRevokedAt != null;
}

/** Records a single-use attempt and returns where to send the user, plus the sealed cookie. */
export async function startFaydaVerification(config: FaydaConfig, userId: string) {
  const discovery = await discover(config);
  const state = randomToken();
  const nonce = randomToken();
  const codeVerifier = randomToken();

  const attempt = await prisma.faydaAuthAttempt.create({
    data: {
      userId,
      stateHash: sha256(state),
      nonceHash: sha256(nonce),
      expiresAt: new Date(Date.now() + ATTEMPT_TTL_SECONDS * 1000),
    },
    select: { id: true },
  });
  const cookie = await new EncryptJWT({ aid: attempt.id, cv: codeVerifier })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(`${ATTEMPT_TTL_SECONDS}s`)
    .encrypt(cookieKey(config.cookieSecret));

  return {
    url: authorizationUrl(config, discovery, { state, nonce, codeVerifier }),
    cookie,
  };
}

async function unseal(config: FaydaConfig, sealed: string | undefined) {
  if (!sealed) return null;
  try {
    const { payload } = await jwtDecrypt(sealed, cookieKey(config.cookieSecret));
    if (typeof payload.aid !== "string" || typeof payload.cv !== "string") return null;
    return { attemptId: payload.aid, codeVerifier: payload.cv };
  } catch {
    return null;
  }
}

// Logs carry an attempt id and a reason code, never claims, tokens or codes.
function fail(reason: string, attemptId?: string): CallbackOutcome {
  logger.warn({ attemptId, reason }, "Fayda verification failed");
  return "failed";
}

/**
 * Finishes the attempt that `state` names for the signed-in user. Fails
 * closed: anything unexpected leaves the user unverified.
 */
export async function completeFaydaVerification(
  config: FaydaConfig,
  userId: string,
  params: CallbackParams,
  sealedCookie: string | undefined,
): Promise<CallbackOutcome> {
  if (params.error) {
    return params.error === "access_denied" ? "cancelled" : fail("provider_error");
  }
  const pkce = await unseal(config, sealedCookie);
  if (!pkce) return fail("missing_cookie");
  if (!params.code || !params.state) return fail("missing_params", pkce.attemptId);

  const attempt = await prisma.faydaAuthAttempt.findUnique({
    where: { stateHash: sha256(params.state) },
    select: { id: true, userId: true, nonceHash: true },
  });
  if (!attempt || attempt.id !== pkce.attemptId) return fail("state_mismatch", pkce.attemptId);
  if (attempt.userId !== userId) return fail("other_user", attempt.id);

  // Spend the attempt before talking to Fayda, so a replay finds it used.
  const now = new Date();
  const claimed = await prisma.faydaAuthAttempt.updateMany({
    where: { id: attempt.id, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (claimed.count !== 1) return fail("used_or_expired", attempt.id);

  let subject: string;
  try {
    subject = await redeemCode(config, {
      code: params.code,
      codeVerifier: pkce.codeVerifier,
      nonceHash: attempt.nonceHash,
    });
  } catch (error) {
    const reason = (error as { code?: string; name?: string }).code ?? (error as Error).name;
    return fail(`redeem:${reason}`, attempt.id);
  }

  const outcome = await saveVerification(userId, subject, config.environment);
  if (outcome === "failed") return fail("subject_changed", attempt.id);
  if (outcome === "revoked") {
    logger.warn({ attemptId: attempt.id }, "Fayda verification refused: revoked by an admin");
    return outcome;
  }
  logger.info({ attemptId: attempt.id, outcome }, "Fayda verification finished");
  return outcome;
}

// FAY-09: only the subject id, the environment and the time are stored.
async function saveVerification(
  userId: string,
  subject: string,
  environment: FaydaEnvironment,
): Promise<CallbackOutcome> {
  const now = new Date();
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.identityVerification.findUnique({
        where: { EndUserId: userId },
        select: { externalId: true },
      });
      // An account keeps the national ID it first verified with.
      if (existing && existing.externalId !== subject) return "failed";

      // FAY-15: conditional on the row, so an admin unverify that commits
      // while the user is at Fayda wins.
      const verified = await tx.endUser.updateMany({
        where: { id: userId, verificationRevokedAt: null },
        data: { isIdVerified: true, verificationMethod: "FAYDA", verifiedAt: now },
      });
      if (verified.count !== 1) return "revoked";

      await tx.identityVerification.upsert({
        where: { EndUserId: userId },
        create: { EndUserId: userId, provider: PROVIDER, externalId: subject, environment, verifiedAt: now },
        update: { environment, verifiedAt: now },
      });
      return "success";
    });
  } catch (error) {
    // The unique (provider, externalId) index: this national ID has another account.
    if ((error as { code?: string }).code === "P2002") return "duplicate";
    throw error;
  }
}
