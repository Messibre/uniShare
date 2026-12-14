-- ADM-08: the admin rentals list pages newest first (createdAt DESC, id DESC).
--
-- Same rule as 20261213122000_browse_and_fk_indexes: on production, build it
-- by hand first so it does not block writes to rentals:
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS "rentals_created_idx" ON "uniShare"."rentals"("createdAt" DESC, "id" DESC);
-- then: npx prisma migrate resolve --applied 20261214150300_rentals_created_index
CREATE INDEX IF NOT EXISTS "rentals_created_idx" ON "uniShare"."rentals"("createdAt" DESC, "id" DESC);
