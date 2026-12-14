import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@/lib/generated/prisma";
import prisma from "@/lib/prisma";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "@/lib/auth";
import { logger } from "@/lib/logger";

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Tabs share one cookie jar, so a second tab can present a token that the
// first tab rotated a moment ago. Within this window that is a race, not a
// stolen token.
const ROTATION_GRACE_MS = 30 * 1000;

type Db = Prisma.TransactionClient | typeof prisma;

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function issueTokens(
  db: Db,
  user: { id: string; role: string },
  sessionId: string,
) {
  const refreshToken = signRefreshToken(user.id, user.role);
  await db.refreshToken.create({
    data: {
      tokenHash: hashToken(refreshToken),
      sessionId,
      EndUserId: user.id,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });
  return { accessToken: signAccessToken(user.id, user.role), refreshToken };
}

/** Signs in on one device. The user's other sessions stay signed in. */
export function startSession(user: { id: string; role: string }) {
  return issueTokens(prisma, user, randomUUID());
}

export type RotateResult =
  | { ok: true; accessToken: string; refreshToken: string }
  | { ok: false; reason: "invalid" | "revoked" | "expired" };

export async function rotateSession(token: string): Promise<RotateResult> {
  try {
    verifyRefreshToken(token);
  } catch {
    return { ok: false, reason: "invalid" };
  }

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { EndUser: { select: { id: true, role: true, deletedAt: true } } },
  });
  if (!stored || stored.EndUser.deletedAt) return { ok: false, reason: "revoked" };
  if (stored.expiresAt <= new Date()) return { ok: false, reason: "expired" };
  const user = stored.EndUser;

  if (stored.revoked) {
    const rotatedRecently =
      stored.rotatedAt !== null &&
      Date.now() - stored.rotatedAt.getTime() < ROTATION_GRACE_MS;
    if (rotatedRecently) {
      const sessionStillLive =
        (await prisma.refreshToken.count({
          where: { sessionId: stored.sessionId, revoked: false },
        })) > 0;
      if (sessionStillLive) {
        return { ok: true, ...(await issueTokens(prisma, user, stored.sessionId)) };
      }
    } else if (stored.rotatedAt) {
      // An old, already-replaced token came back: someone copied it.
      await prisma.refreshToken.updateMany({
        where: { sessionId: stored.sessionId, revoked: false },
        data: { revoked: true },
      });
      logger.warn(
        { type: "refresh_token_reuse", userId: user.id },
        "Refresh token reused; session revoked",
      );
    }
    return { ok: false, reason: "revoked" };
  }

  const tokens = await prisma.$transaction(async (tx) => {
    await tx.refreshToken.updateMany({
      where: { id: stored.id, revoked: false },
      data: { revoked: true, rotatedAt: new Date() },
    });
    return issueTokens(tx, user, stored.sessionId);
  });
  return { ok: true, ...tokens };
}

/** Signs out the device that holds this token. */
export async function revokeSession(token: string) {
  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { sessionId: true },
  });
  if (!stored) return;
  await prisma.refreshToken.updateMany({
    where: { sessionId: stored.sessionId, revoked: false },
    data: { revoked: true },
  });
}
