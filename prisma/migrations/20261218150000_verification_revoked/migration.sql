-- FAY-15: an admin unverify sets verificationRevokedAt, and only an admin
-- verify clears it. While it is set, Fayda refuses to verify the account.
-- Nullable, so existing rows need no backfill.
--
-- Rollback: ALTER TABLE "uniShare"."EndUsers" DROP COLUMN "verificationRevokedAt";

-- AlterTable
ALTER TABLE "uniShare"."EndUsers" ADD COLUMN     "verificationRevokedAt" TIMESTAMP(3);
