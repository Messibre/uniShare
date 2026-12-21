import prisma from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma";
import { LAST_ADMIN } from "@/lib/auth-guard";

/**
 * Deletes an account. The row stays, so rentals and payments keep their
 * renter and owner for accounting, but everything that identifies the
 * person is removed and their listings come off the site. The placeholder
 * email keeps the unique index happy and frees the real address for a new
 * sign-up.
 */
export async function deleteAccount(userId: string) {
  return prisma.$transaction((tx) => anonymizeAccount(tx, userId));
}

/**
 * deleteAccount inside a transaction the caller owns. Throws LAST_ADMIN
 * rather than delete the only admin who can still make changes.
 */
export async function anonymizeAccount(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const user = await tx.endUser.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true, isDemoAdmin: true },
  });
  if (!user) return false;
  if (user.role === "ADMIN" && !user.isDemoAdmin) {
    await refuseIfLastAdmin(tx, userId);
  }

  await tx.endUser.update({
    where: { id: userId },
    data: {
      deletedAt: new Date(),
      fullName: "Deleted user",
      email: `deleted-${userId}@deleted.invalid`,
      phone: null,
      // Not a bcrypt hash, so no password can ever match it.
      passwordHash: "!",
      // The ID check is deleted below, so nothing verifies this account.
      isIdVerified: false,
    },
  });
  await tx.refreshToken.updateMany({
    where: { EndUserId: userId, revoked: false },
    data: { revoked: true },
  });
  // The Fayda ID number is personal data too.
  await tx.identityVerification.deleteMany({ where: { EndUserId: userId } });
  await tx.passwordResetToken.deleteMany({ where: { email: user.email } });
  await tx.payoutAccount.deleteMany({ where: { userId } });
  // Nobody can hand over or answer for these items any more.
  await tx.item.updateMany({
    where: { ownerId: userId, listingStatus: { not: "REMOVED" } },
    data: { listingStatus: "REMOVED" },
  });
  return true;
}

/**
 * Locks every active admin row first, so two admins deleting their accounts
 * at the same time can't both see the other one and both go.
 */
async function refuseIfLastAdmin(tx: Prisma.TransactionClient, userId: string) {
  const admins = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "uniShare"."EndUsers"
    WHERE "role" = 'ADMIN' AND "deletedAt" IS NULL AND "isDemoAdmin" = false
    FOR UPDATE`;
  if (!admins.some((admin) => admin.id !== userId)) {
    throw new Error(LAST_ADMIN);
  }
}
