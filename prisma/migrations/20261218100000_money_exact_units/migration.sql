-- DB-11 / F8: money moves from DOUBLE PRECISION to numeric(12,2), so every
-- amount is stored exactly. numeric(12,2) holds up to 9,999,999,999.99 ETB.
--
-- Values are kept exactly. A float8 converts to numeric at 15 significant
-- digits, the precision float8 guarantees, so a value stored as 12.5 or as
-- the drift 39.989999999999995 becomes 12.50 or 39.99. exact_money() refuses
-- any value that would change beyond that (three or more decimals, too
-- large, NaN, infinity), and the whole migration rolls back. It checks each
-- row during the rewrite, so there is no extra scan and no gap in which a
-- write could slip past the check. To list such rows beforehand (read-only):
--   SELECT id, "pricePerDay", deposit FROM "uniShare"."items"
--   WHERE "pricePerDay"::numeric <> round("pricePerDay"::numeric, 2)
--      OR deposit::numeric <> round(deposit::numeric, 2);
-- and the same for rentals."totalPrice" and payments.amount.
--
-- COST. Changing a column's type rewrites the whole table and rebuilds every
-- index on it under an ACCESS EXCLUSIVE lock: nobody can read or write the
-- table until it ends. float8 to numeric is never a metadata-only change.
--   items (~1,000,000 rows): one rewrite for both columns, since they share
--     one ALTER TABLE, plus rebuilding its 6 indexes. Browse, item pages and
--     booking are down for the whole rewrite. Estimate, not measured: tens of
--     seconds to a few minutes. Time it on a Neon branch of production.
--   rentals, payments: rewritten the same way. They should be far smaller
--     than items; check with SELECT count(*) first. rentals also rebuilds
--     rentals_no_overlap (GiST). Prisma sends the file as one script, which
--     Postgres runs as one transaction, so every lock is held to the end.
-- The CHECK constraints from 20261214140000 are rebuilt with their columns
-- and stay NOT VALID. lock_timeout makes the migration fail instead of
-- waiting behind a long query, where its queued lock would block everyone.
--
-- Run this file as is wherever a short outage is fine: development, preview
-- branches, or production in a maintenance window.
--
-- PRODUCTION WITHOUT THE OUTAGE (items only; rentals and payments are small):
-- 1. Deploy nothing yet. Create the check as a permanent function, add the
--    new columns (instant: nullable, no default) and keep them in sync:
--      CREATE FUNCTION "uniShare".exact_money(amount double precision) ...
--        (same body as pg_temp.exact_money below)
--      ALTER TABLE "uniShare"."items"
--        ADD COLUMN "pricePerDay_new" numeric(12,2),
--        ADD COLUMN "deposit_new" numeric(12,2);
--      CREATE FUNCTION "uniShare".items_money_sync() RETURNS trigger
--      LANGUAGE plpgsql AS $f$ BEGIN
--        NEW."pricePerDay_new" := "uniShare".exact_money(NEW."pricePerDay");
--        NEW."deposit_new" := "uniShare".exact_money(NEW."deposit");
--        RETURN NEW; END $f$;
--      CREATE TRIGGER items_money_sync BEFORE INSERT OR UPDATE OF
--        "pricePerDay", "deposit" ON "uniShare"."items"
--        FOR EACH ROW EXECUTE FUNCTION "uniShare".items_money_sync();
-- 2. Backfill in batches of 10,000 ids, each its own transaction (row locks
--    only), until a batch updates 0 rows:
--      UPDATE "uniShare"."items" SET
--        "pricePerDay_new" = "uniShare".exact_money("pricePerDay"),
--        "deposit_new" = "uniShare".exact_money("deposit")
--      WHERE id IN (SELECT id FROM "uniShare"."items" WHERE id > :last_id
--                   ORDER BY id LIMIT 10000);
--    Then VACUUM (ANALYZE) "uniShare"."items";
-- 3. Make the new price NOT NULL without a locked scan:
--      ALTER TABLE "uniShare"."items" ADD CONSTRAINT items_price_new_nn
--        CHECK ("pricePerDay_new" IS NOT NULL) NOT VALID;
--      ALTER TABLE "uniShare"."items" VALIDATE CONSTRAINT items_price_new_nn;
--      ALTER TABLE "uniShare"."items" ALTER COLUMN "pricePerDay_new" SET NOT NULL;
--      ALTER TABLE "uniShare"."items" DROP CONSTRAINT items_price_new_nn;
-- 4. Swap in one transaction (metadata only, milliseconds), then deploy this
--    commit's app at once: the old app does not expect Decimal values.
--      BEGIN; SET LOCAL lock_timeout = '5s';
--      DROP TRIGGER items_money_sync ON "uniShare"."items";
--      ALTER TABLE "uniShare"."items" DROP COLUMN "pricePerDay", DROP COLUMN "deposit";
--      ALTER TABLE "uniShare"."items" RENAME COLUMN "pricePerDay_new" TO "pricePerDay";
--      ALTER TABLE "uniShare"."items" RENAME COLUMN "deposit_new" TO "deposit";
--      ALTER TABLE "uniShare"."items" ADD CONSTRAINT "items_price_positive"
--        CHECK ("pricePerDay" > 0) NOT VALID;
--      ALTER TABLE "uniShare"."items" ADD CONSTRAINT "items_deposit_nonnegative"
--        CHECK ("deposit" IS NULL OR "deposit" >= 0) NOT VALID;
--      COMMIT;
-- 5. Run the rentals and payments part of this file by hand (with the
--    pg_temp function), drop the two "uniShare" functions, then record the
--    migration without running it:
--      npx prisma migrate resolve --applied 20261218100000_money_exact_units
--
-- Rollback: ALTER COLUMN ... TYPE double precision on the same columns. It
-- rewrites the tables again and keeps every value.

SET lock_timeout = '5s';

CREATE FUNCTION pg_temp.exact_money(amount double precision)
RETURNS numeric
LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF amount IS NULL THEN
    RETURN NULL;
  END IF;
  IF NOT (abs(amount) < 1e10) OR amount::numeric <> round(amount::numeric, 2) THEN
    RAISE EXCEPTION 'Money value % is not a whole number of santim or does not fit numeric(12,2). Fix it, then rerun.', amount;
  END IF;
  RETURN amount::numeric(12,2);
END $$;

-- AlterTable
ALTER TABLE "uniShare"."items"
  ALTER COLUMN "pricePerDay" SET DATA TYPE DECIMAL(12,2) USING pg_temp.exact_money("pricePerDay"),
  ALTER COLUMN "deposit" SET DATA TYPE DECIMAL(12,2) USING pg_temp.exact_money("deposit");

-- AlterTable
ALTER TABLE "uniShare"."rentals"
  ALTER COLUMN "totalPrice" SET DATA TYPE DECIMAL(12,2) USING pg_temp.exact_money("totalPrice");

-- AlterTable
ALTER TABLE "uniShare"."payments"
  ALTER COLUMN "amount" SET DATA TYPE DECIMAL(12,2) USING pg_temp.exact_money("amount");
