-- DATA-02. Adding a column with a constant default does not rewrite the table,
-- so this is instant on the 1M-row items table. Existing rows get the
-- "generated" values; the defaults then switch to "curated" for new rows.
SET lock_timeout = '5s';

ALTER TABLE "uniShare"."items" ADD COLUMN IF NOT EXISTS "sortRank" SMALLINT NOT NULL DEFAULT 2;
ALTER TABLE "uniShare"."items" ADD COLUMN IF NOT EXISTS "isSynthetic" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "uniShare"."items" ADD COLUMN IF NOT EXISTS "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "uniShare"."items" ADD COLUMN IF NOT EXISTS "isFeatured" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "uniShare"."items" ALTER COLUMN "sortRank" SET DEFAULT 1;
ALTER TABLE "uniShare"."items" ALTER COLUMN "isSynthetic" SET DEFAULT false;

-- Mark the real items that already exist as curated. Generated items are named
-- "Rental Item #<n>" (user-owned) or "Platform Item #<n>" (500,000 platform
-- rows). Stop instead of rewriting rows if that premise is wrong.
DO $$
DECLARE
  curated_count bigint;
BEGIN
  SELECT count(*) INTO curated_count
  FROM "uniShare"."items"
  WHERE "name" !~ '^(Rental|Platform) Item #[0-9]+$' AND "isSynthetic";

  IF curated_count > 10000 THEN
    RAISE EXCEPTION 'Expected a few curated items, found %. Check the generated-name pattern before marking rows.', curated_count;
  END IF;

  UPDATE "uniShare"."items"
  SET "sortRank" = 1, "isSynthetic" = false
  WHERE "name" !~ '^(Rental|Platform) Item #[0-9]+$' AND "isSynthetic";
END $$;
