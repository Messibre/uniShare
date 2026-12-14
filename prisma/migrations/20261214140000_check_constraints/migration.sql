-- DB-10: rules the database enforces even if application code misses them.
--
-- NOT VALID makes each ADD instant: new and updated rows are checked at
-- once, and the 1M existing items are not scanned under a write lock.
-- Afterwards, check the old rows by hand. VALIDATE does not block writes:
--   ALTER TABLE "uniShare"."items"   VALIDATE CONSTRAINT "items_price_positive";
--   ALTER TABLE "uniShare"."items"   VALIDATE CONSTRAINT "items_deposit_nonnegative";
--   ALTER TABLE "uniShare"."rentals" VALIDATE CONSTRAINT "rentals_dates_ordered";
--   ALTER TABLE "uniShare"."rentals" VALIDATE CONSTRAINT "rentals_total_nonnegative";
-- If one fails, fix the rows it names first.
--
-- Rollback: ALTER TABLE ... DROP CONSTRAINT IF EXISTS <name>; for each.

ALTER TABLE "uniShare"."items"
  ADD CONSTRAINT "items_price_positive" CHECK ("pricePerDay" > 0) NOT VALID;
ALTER TABLE "uniShare"."items"
  ADD CONSTRAINT "items_deposit_nonnegative" CHECK ("deposit" IS NULL OR "deposit" >= 0) NOT VALID;
ALTER TABLE "uniShare"."rentals"
  ADD CONSTRAINT "rentals_dates_ordered" CHECK ("endDate" > "startDate") NOT VALID;
ALTER TABLE "uniShare"."rentals"
  ADD CONSTRAINT "rentals_total_nonnegative" CHECK ("totalPrice" >= 0) NOT VALID;
