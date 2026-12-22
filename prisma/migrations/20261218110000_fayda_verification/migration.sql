-- FAY-04: Fayda verification. How each user was verified, one national ID
-- per account, and the short-lived sign-in attempts.
--
-- identity_verifications had no writer before this change. Any row already
-- there predates Fayda production access, so it is labelled sandbox.
--
-- Rollback: DROP TABLE "uniShare"."fayda_auth_attempts";
--           DROP INDEX "uniShare"."identity_verifications_provider_externalId_key";
--           ALTER TABLE "uniShare"."identity_verifications" DROP COLUMN "environment";
--           ALTER TABLE "uniShare"."EndUsers" DROP COLUMN "verificationMethod", DROP COLUMN "verifiedAt";
--           DROP TYPE "uniShare"."VerificationMethod";

-- CreateEnum
CREATE TYPE "uniShare"."VerificationMethod" AS ENUM ('NONE', 'FAYDA', 'ADMIN_MANUAL');

-- AlterTable
ALTER TABLE "uniShare"."EndUsers" ADD COLUMN     "verificationMethod" "uniShare"."VerificationMethod" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "verifiedAt" TIMESTAMP(3);

-- V3: users an admin already verified stay verified, recorded as ADMIN_MANUAL.
-- verifiedAt stays NULL: the date they were verified was never recorded.
UPDATE "uniShare"."EndUsers" SET "verificationMethod" = 'ADMIN_MANUAL' WHERE "isIdVerified" = true;

-- AlterTable
ALTER TABLE "uniShare"."identity_verifications" ADD COLUMN     "environment" TEXT NOT NULL DEFAULT 'sandbox';
ALTER TABLE "uniShare"."identity_verifications" ALTER COLUMN "environment" DROP DEFAULT;

-- CreateTable
CREATE TABLE "uniShare"."fayda_auth_attempts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "stateHash" TEXT NOT NULL,
    "nonceHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "fayda_auth_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fayda_auth_attempts_stateHash_key" ON "uniShare"."fayda_auth_attempts"("stateHash");

-- CreateIndex
CREATE INDEX "fayda_auth_attempts_userId_idx" ON "uniShare"."fayda_auth_attempts"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "identity_verifications_provider_externalId_key" ON "uniShare"."identity_verifications"("provider", "externalId");

-- AddForeignKey
ALTER TABLE "uniShare"."fayda_auth_attempts" ADD CONSTRAINT "fayda_auth_attempts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "uniShare"."EndUsers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
