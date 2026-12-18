-- Slice 2 (H2, M3): campus rows, meeting point, listing status.
--
-- Cost on a ~1,000,000-row items table:
-- * CREATE TYPE and both ADD COLUMNs change only the catalog. Since
--   Postgres 11 a NOT NULL column with a constant default is not written to
--   existing rows, so nothing is rewritten; the ACCESS EXCLUSIVE lock lasts
--   milliseconds, and lock_timeout stops it queueing behind long reads.
-- * The campus INSERT writes 8 rows to a tiny table.
-- * The REMOVED backfill is one sequential scan of items (no index covers
--   status alone; seconds at 1M rows). It updates and row-locks only the
--   removed rows; reads and other writes go on.
-- * No index is added. Browse keeps using items_browse_*_idx
--   (WHERE status = 'AVAILABLE') and checks listingStatus = 'PUBLISHED' on
--   the rows they return, nearly all of which are PUBLISHED. If paused or
--   withdrawn listings ever become common, rebuild those partial indexes
--   with AND "listingStatus" = 'PUBLISHED' by hand, using
--   CREATE INDEX CONCURRENTLY outside a migration, then drop the old ones.
SET lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "uniShare"."ListingStatus" AS ENUM ('PUBLISHED', 'PAUSED', 'WITHDRAWN', 'REMOVED');

-- AlterTable
ALTER TABLE "uniShare"."items" ADD COLUMN     "listingStatus" "uniShare"."ListingStatus" NOT NULL DEFAULT 'PUBLISHED',
ADD COLUMN     "meetingPoint" TEXT;

-- The campuses in lib/campuses.ts. items.campusId and EndUsers.campusId
-- reference this table. Existing items keep campusId NULL (generated items
-- show under "All campuses" only).
INSERT INTO "uniShare"."campuses" ("id", "name", "city") VALUES
  ('aau-sidist-kilo', 'AAU Sidist Kilo', 'Addis Ababa'),
  ('aau-arat-kilo', 'AAU Arat Kilo', 'Addis Ababa'),
  ('aau-amist-kilo', 'AAU Amist Kilo (AAiT)', 'Addis Ababa'),
  ('aau-tikur-anbessa', 'AAU Tikur Anbessa', 'Addis Ababa'),
  ('aastu', 'Addis Ababa Science and Technology University', 'Addis Ababa'),
  ('kotebe', 'Kotebe University of Education', 'Addis Ababa'),
  ('ecsu', 'Ethiopian Civil Service University', 'Addis Ababa'),
  ('st-marys', 'St. Mary''s University', 'Addis Ababa')
ON CONFLICT DO NOTHING;

-- Visibility moves out of Item.status. A REMOVED item (removed by an admin,
-- or deleted by its owner before this change; the two cannot be told apart)
-- becomes listingStatus REMOVED; every other item is PUBLISHED by default.
-- status itself is not touched: rentals still write RENTED, and rentals and
-- payments still read RENTED, MAINTENANCE and REMOVED.
UPDATE "uniShare"."items" SET "listingStatus" = 'REMOVED' WHERE "status" = 'REMOVED';
