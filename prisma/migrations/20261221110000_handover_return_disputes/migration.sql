-- Slices 5 and 6: handover, no-show, return condition and disputes (H1, H3
-- to H6, C2 to C4).
--
-- Generated with `prisma migrate diff --from-schema <previous schema>
-- --to-schema prisma/schema.prisma --script`. Only new enums, nullable
-- columns and a new table: nothing is rewritten or backfilled. Rentals that
-- were ACTIVE before this have no handoverAt, so their renters cannot object
-- to a handover that happened before the rule existed.
--
-- Rollback: DROP TABLE "uniShare"."disputes"; drop the ten new rentals
-- columns and the five new types. DISPUTE_RESOLVE cannot be removed from
-- AdminAction without swapping the type.

-- CreateEnum
CREATE TYPE "uniShare"."ConditionVerdict" AS ENUM ('OK', 'PROBLEM');

-- CreateEnum
CREATE TYPE "uniShare"."DepositOutcome" AS ENUM ('FULL_REFUND', 'PARTIAL_REFUND', 'NO_REFUND');

-- CreateEnum
CREATE TYPE "uniShare"."DisputeKind" AS ENUM ('HANDOVER', 'NO_SHOW', 'RETURN_CONDITION', 'MISSING_ITEM');

-- CreateEnum
CREATE TYPE "uniShare"."DisputeStatus" AS ENUM ('OPEN', 'RESOLVED');

-- CreateEnum
CREATE TYPE "uniShare"."DisputeResolution" AS ENUM ('FULL_REFUND', 'PARTIAL_REFUND', 'NO_REFUND', 'HANDED_OVER', 'CANCELLED');

-- AlterEnum
ALTER TYPE "uniShare"."AdminAction" ADD VALUE 'DISPUTE_RESOLVE';

-- AlterTable
ALTER TABLE "uniShare"."rentals" ADD COLUMN     "depositOutcome" "uniShare"."DepositOutcome",
ADD COLUMN     "depositToLender" DECIMAL(12,2),
ADD COLUMN     "handoverAt" TIMESTAMP(3),
ADD COLUMN     "ownerCondition" "uniShare"."ConditionVerdict",
ADD COLUMN     "ownerConditionNote" TEXT,
ADD COLUMN     "ownerConditionPhotoUrl" TEXT,
ADD COLUMN     "renterCondition" "uniShare"."ConditionVerdict",
ADD COLUMN     "renterConditionNote" TEXT,
ADD COLUMN     "renterConditionPhotoUrl" TEXT,
ADD COLUMN     "rescheduledAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "uniShare"."disputes" (
    "id" TEXT NOT NULL,
    "rentalId" TEXT NOT NULL,
    "kind" "uniShare"."DisputeKind" NOT NULL,
    "status" "uniShare"."DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "openedById" TEXT,
    "notes" TEXT NOT NULL,
    "resolution" "uniShare"."DisputeResolution",
    "depositToLender" DECIMAL(12,2),
    "reason" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disputes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "disputes_status_idx" ON "uniShare"."disputes"("status", "createdAt");

-- CreateIndex
CREATE INDEX "disputes_rental_idx" ON "uniShare"."disputes"("rentalId");

-- AddForeignKey
ALTER TABLE "uniShare"."disputes" ADD CONSTRAINT "disputes_rentalId_fkey" FOREIGN KEY ("rentalId") REFERENCES "uniShare"."rentals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

