-- Item.status goes. Whether an item is free on given dates comes from rentals
-- and availability blocks; whether it is shown and takes requests comes from
-- listingStatus. Nothing writes status any more, so its RENTED flag went
-- stale, and its other values duplicate listingStatus: MAINTENANCE is PAUSED,
-- REMOVED is REMOVED.
--
-- Generated with `prisma migrate diff`, then edited: the backfill is added,
-- and the new indexes are created first, with IF NOT EXISTS.
--
-- PRODUCTION (~1,000,000 items). Do these in order:
-- 1. Build the new indexes by hand first, outside a transaction. A plain
--    CREATE INDEX blocks writes to items while it runs:
--      CREATE INDEX CONCURRENTLY IF NOT EXISTS "items_published_idx" ON "uniShare"."items"("sortRank", "createdAt" DESC, "id" DESC) WHERE ("listingStatus" = 'PUBLISHED');
--      CREATE INDEX CONCURRENTLY IF NOT EXISTS "items_published_cat_idx" ON "uniShare"."items"("category", "sortRank", "createdAt" DESC, "id" DESC) WHERE ("listingStatus" = 'PUBLISHED');
--      CREATE INDEX CONCURRENTLY IF NOT EXISTS "items_published_campus_idx" ON "uniShare"."items"("campusId", "sortRank", "createdAt" DESC, "id" DESC) WHERE ("listingStatus" = 'PUBLISHED');
--    and check none is left invalid (drop and rebuild any that is):
--      SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
-- 2. Deploy the app. It never reads or writes status, so it runs on the old
--    schema. Code from before this change selects status and fails once the
--    column is gone, so no old instance may serve after step 3.
-- 3. Run `prisma migrate deploy`. With the indexes already built, the
--    CREATE INDEX lines below do nothing. The rest costs:
--    * The backfill: one sequential scan of items (no index covers status
--      alone; seconds at 1M rows). It updates and row-locks only the rows
--      it changes; reads and other writes go on.
--    * DROP INDEX, DROP COLUMN and DROP TYPE change only the catalog. The
--      column's data stays on disk until rows are rewritten; nothing is
--      rewritten now. Each takes an ACCESS EXCLUSIVE lock for milliseconds,
--      and lock_timeout stops it queueing behind long reads.
SET lock_timeout = '5s';

-- Carry the old meanings over before status goes. REMOVED: items of deleted
-- accounts, which only set status. MAINTENANCE: the owner had paused it.
UPDATE "uniShare"."items"
SET "listingStatus" = CASE "status"
  WHEN 'REMOVED' THEN 'REMOVED'::"uniShare"."ListingStatus"
  ELSE 'PAUSED'::"uniShare"."ListingStatus"
END
WHERE ("status" = 'REMOVED' AND "listingStatus" <> 'REMOVED')
   OR ("status" = 'MAINTENANCE' AND "listingStatus" = 'PUBLISHED');

-- CreateIndex
CREATE INDEX IF NOT EXISTS "items_published_idx" ON "uniShare"."items"("sortRank", "createdAt" DESC, "id" DESC) WHERE ("listingStatus" = 'PUBLISHED');

-- CreateIndex
CREATE INDEX IF NOT EXISTS "items_published_cat_idx" ON "uniShare"."items"("category", "sortRank", "createdAt" DESC, "id" DESC) WHERE ("listingStatus" = 'PUBLISHED');

-- CreateIndex
CREATE INDEX IF NOT EXISTS "items_published_campus_idx" ON "uniShare"."items"("campusId", "sortRank", "createdAt" DESC, "id" DESC) WHERE ("listingStatus" = 'PUBLISHED');

-- DropIndex
DROP INDEX "uniShare"."items_browse_idx";

-- DropIndex
DROP INDEX "uniShare"."items_browse_cat_idx";

-- DropIndex
DROP INDEX "uniShare"."items_browse_campus_idx";

-- AlterTable
ALTER TABLE "uniShare"."items" DROP COLUMN "status";

-- DropEnum
DROP TYPE "uniShare"."ItemStatus";
