-- DATA-07: "N curated" counts on browse and admin.
--
-- Same rule as 20261213122000_browse_and_fk_indexes: on production, build it
-- by hand first so it does not block writes to the 1M-row items table:
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS "items_curated_idx" ON "uniShare"."items"("category") WHERE ("isSynthetic" = false);
-- then: npx prisma migrate resolve --applied 20261214130000_items_curated_index
CREATE INDEX IF NOT EXISTS "items_curated_idx" ON "uniShare"."items"("category") WHERE ("isSynthetic" = false);
