-- Slice 3: a rental starts as a request, the owner approves, approval holds
-- the dates while the borrower pays (B1 to B8).
--
-- Generated with `prisma migrate diff --from-schema <previous schema>
-- --to-schema prisma/schema.prisma --script`, then edited by hand:
--   * rentals_no_overlap is dropped before the status type changes (its
--     predicate names old enum values) and added back with the new states.
--   * old status values are mapped explicitly instead of cast.
--   * the exclusion constraint and the CHECK on availability_blocks are not
--     in schema.prisma: Prisma cannot describe them, so they live only here.
--
-- Old to new status, in rentals and in both columns of rental_status_logs:
--   PENDING   -> REQUESTED  (the owner never approved it; B1). Requests older
--                            than 24 hours expire on the next expiry run.
--   RETURNED  -> COMPLETED  (returned rentals had nothing left to settle)
--   CONFIRMED, ACTIVE, OVERDUE, CANCELLED keep their names.
--
-- Rollback: drop rentals_no_overlap, availability_blocks, "holdExpiresAt" and
-- "actorId"; swap the type back the same way with REQUESTED/AWAITING_PAYMENT
-- -> PENDING, RETURN_PENDING/COMPLETED -> RETURNED, DECLINED/EXPIRED/WITHDRAWN
-- -> CANCELLED, DISPUTED -> ACTIVE; then re-run 20261213123000. The two
-- AdminAction values cannot be removed without the same type swap.

SET lock_timeout = '5s';

ALTER TABLE "uniShare"."rentals" DROP CONSTRAINT IF EXISTS "rentals_no_overlap";

-- AlterEnum
CREATE TYPE "uniShare"."RentalStatus_new" AS ENUM ('REQUESTED', 'AWAITING_PAYMENT', 'CONFIRMED', 'ACTIVE', 'RETURN_PENDING', 'COMPLETED', 'DECLINED', 'EXPIRED', 'WITHDRAWN', 'CANCELLED', 'OVERDUE', 'DISPUTED');
ALTER TABLE "uniShare"."rentals" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "uniShare"."rentals" ALTER COLUMN "status" TYPE "uniShare"."RentalStatus_new"
  USING (CASE "status"::text WHEN 'PENDING' THEN 'REQUESTED' WHEN 'RETURNED' THEN 'COMPLETED' ELSE "status"::text END)::"uniShare"."RentalStatus_new";
ALTER TABLE "uniShare"."rental_status_logs" ALTER COLUMN "oldStatus" TYPE "uniShare"."RentalStatus_new"
  USING (CASE "oldStatus"::text WHEN 'PENDING' THEN 'REQUESTED' WHEN 'RETURNED' THEN 'COMPLETED' ELSE "oldStatus"::text END)::"uniShare"."RentalStatus_new";
ALTER TABLE "uniShare"."rental_status_logs" ALTER COLUMN "newStatus" TYPE "uniShare"."RentalStatus_new"
  USING (CASE "newStatus"::text WHEN 'PENDING' THEN 'REQUESTED' WHEN 'RETURNED' THEN 'COMPLETED' ELSE "newStatus"::text END)::"uniShare"."RentalStatus_new";
ALTER TYPE "uniShare"."RentalStatus" RENAME TO "RentalStatus_old";
ALTER TYPE "uniShare"."RentalStatus_new" RENAME TO "RentalStatus";
DROP TYPE "uniShare"."RentalStatus_old";
ALTER TABLE "uniShare"."rentals" ALTER COLUMN "status" SET DEFAULT 'REQUESTED';

-- AlterEnum. Not used in this migration, so adding them inside its
-- transaction is allowed (PostgreSQL 12+).
ALTER TYPE "uniShare"."AdminAction" ADD VALUE 'ITEM_BLOCK_DATES';
ALTER TYPE "uniShare"."AdminAction" ADD VALUE 'ITEM_UNBLOCK_DATES';

-- AlterTable
ALTER TABLE "uniShare"."rentals" ADD COLUMN     "holdExpiresAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "uniShare"."rental_status_logs" ADD COLUMN     "actorId" TEXT;

-- CreateTable
CREATE TABLE "uniShare"."availability_blocks" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "availability_blocks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "availability_blocks_dates_ordered" CHECK ("endDate" > "startDate")
);

-- CreateIndex
CREATE INDEX "availability_blocks_itemId_startDate_idx" ON "uniShare"."availability_blocks"("itemId", "startDate");

-- B8: two holds or bookings for one item never overlap. Ranges are half-open,
-- [startDate, endDate): a booking may start the day another ends.
--
-- A row blocks its dates while it holds or has the item: an approved hold
-- (AWAITING_PAYMENT), a paid booking, or a rental whose item has not come
-- back ("returnedAt" IS NULL; ACTIVE, OVERDUE, and a DISPUTED or
-- RETURN_PENDING one recorded before the return). Requests do not block.
--
-- A hold past "holdExpiresAt" still matches here, because a constraint cannot
-- read the clock. Approval moves overlapping expired holds to EXPIRED in the
-- same transaction before it writes its own hold, and availability reads
-- treat them as free, so a late expiry job never blocks dates.
--
-- The connection's search_path is the uniShare schema only, so the extension
-- and its operator class are named with their schema.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

-- OVERDUE rentals were outside the old constraint, so a booking may already
-- overlap one. Say which instead of failing with a bare constraint error.
DO $$
DECLARE
  clashes bigint;
BEGIN
  SELECT count(*) INTO clashes
  FROM "uniShare"."rentals" a
  JOIN "uniShare"."rentals" b
    ON a."itemId" = b."itemId" AND a.id < b.id
   AND tsrange(a."startDate", a."endDate", '[)') && tsrange(b."startDate", b."endDate", '[)')
  WHERE a.status IN ('AWAITING_PAYMENT', 'CONFIRMED', 'ACTIVE', 'OVERDUE', 'RETURN_PENDING', 'DISPUTED')
    AND a."returnedAt" IS NULL AND a."deletedAt" IS NULL
    AND b.status IN ('AWAITING_PAYMENT', 'CONFIRMED', 'ACTIVE', 'OVERDUE', 'RETURN_PENDING', 'DISPUTED')
    AND b."returnedAt" IS NULL AND b."deletedAt" IS NULL;

  IF clashes > 0 THEN
    RAISE EXCEPTION '% pairs of live rentals already overlap. Cancel or fix them before adding rentals_no_overlap.', clashes;
  END IF;
END $$;

ALTER TABLE "uniShare"."rentals"
  ADD CONSTRAINT "rentals_no_overlap"
  EXCLUDE USING gist (
    "itemId" public.gist_text_ops WITH =,
    tsrange("startDate", "endDate", '[)') WITH &&
  )
  WHERE (
    status IN ('AWAITING_PAYMENT', 'CONFIRMED', 'ACTIVE', 'OVERDUE', 'RETURN_PENDING', 'DISPUTED')
    AND "returnedAt" IS NULL
    AND "deletedAt" IS NULL
  );
