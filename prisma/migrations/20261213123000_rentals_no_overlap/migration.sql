-- DB-09 / SEC-06. The API checks for overlap and then inserts in two steps,
-- so two requests can book the same dates. This constraint makes the database
-- refuse the second one. Ranges are half-open: [startDate, endDate).
-- Prisma cannot describe exclusion constraints, so it lives only here.
SET lock_timeout = '5s';

-- The Prisma connection's search_path is the uniShare schema only, so the
-- extension and its operator class are named with their schema.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

-- Adding the constraint fails if live rentals already overlap. Say which.
DO $$
DECLARE
  clashes bigint;
BEGIN
  SELECT count(*) INTO clashes
  FROM "uniShare"."rentals" a
  JOIN "uniShare"."rentals" b
    ON a."itemId" = b."itemId" AND a.id < b.id
   AND tsrange(a."startDate", a."endDate", '[)') && tsrange(b."startDate", b."endDate", '[)')
  WHERE a.status IN ('PENDING', 'CONFIRMED', 'ACTIVE') AND a."deletedAt" IS NULL
    AND b.status IN ('PENDING', 'CONFIRMED', 'ACTIVE') AND b."deletedAt" IS NULL;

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
  WHERE (status IN ('PENDING', 'CONFIRMED', 'ACTIVE') AND "deletedAt" IS NULL);
