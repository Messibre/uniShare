import { NextResponse } from "next/server";
import type { VerificationMethod } from "@/lib/generated/prisma";

type GateUser = { isIdVerified: boolean; deletedAt?: Date | null };

/** V1: only a verified, not deleted account may list items or request rentals. */
export function canTransact(user: GateUser) {
  return user.isIdVerified && !user.deletedAt;
}

/** The 403 to return when `user` may not transact, or null when they may. */
export function verificationRequired(user: GateUser, message: string) {
  if (canTransact(user)) return null;
  return NextResponse.json(
    { error: message, code: "VERIFICATION_REQUIRED" },
    { status: 403 },
  );
}

type StatusRow = {
  isIdVerified: boolean;
  verificationMethod: VerificationMethod;
  verifiedAt: Date | null;
  identityVerification: { environment: string } | null;
  verificationRevokedAt: Date | null;
};

/**
 * What the UI shows. V6: a sandbox verification says so. A verified user
 * with no method (seeded before methods existed) counts as admin-verified.
 * FAY-15: an unverified user whose verification an admin removed is told so.
 */
export function verificationStatus(row: StatusRow) {
  const method: VerificationMethod = !row.isIdVerified
    ? "NONE"
    : row.verificationMethod === "FAYDA"
      ? "FAYDA"
      : "ADMIN_MANUAL";
  const label = {
    NONE: "Not verified",
    ADMIN_MANUAL: "Verified by admin",
    FAYDA:
      row.identityVerification?.environment === "production"
        ? "Verified with Fayda"
        : "Verified (Fayda sandbox)",
  }[method];
  const revoked = row.verificationRevokedAt !== null;
  return {
    verified: row.isIdVerified,
    method,
    verifiedAt: row.verifiedAt,
    revoked,
    label: revoked ? "Verification removed by an admin" : label,
  };
}
