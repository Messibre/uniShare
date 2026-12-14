import prisma from "@/lib/prisma";
import type { Prisma } from "@/lib/generated/prisma";

/**
 * Deletes an account. The row stays, so rentals and payments keep their
 * renter and owner for accounting, but everything that identifies the
 * person is removed. The placeholder email keeps the unique index happy
 * and frees the real address for a new sign-up.
 */
export async function deleteAccount(userId: string) {
  return prisma.$transaction((tx) => anonymizeAccount(tx, userId));
}

/** deleteAccount inside a transaction the caller owns. */
export async function anonymizeAccount(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const user = await tx.endUser.findUnique({
    where: { id: userId },
    select: { id: true, email: true },
  });
  if (!user) return false;

  await tx.endUser.update({
    where: { id: userId },
    data: {
      deletedAt: new Date(),
      fullName: "Deleted user",
      email: `deleted-${userId}@deleted.invalid`,
      phone: null,
      // Not a bcrypt hash, so no password can ever match it.
      passwordHash: "!",
    },
  });
  await tx.refreshToken.updateMany({
    where: { EndUserId: userId, revoked: false },
    data: { revoked: true },
  });
  // The Fayda ID number is personal data too.
  await tx.identityVerification.deleteMany({ where: { EndUserId: userId } });
  await tx.passwordResetToken.deleteMany({ where: { email: user.email } });
  return true;
}
