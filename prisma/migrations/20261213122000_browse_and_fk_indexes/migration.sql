-- DB-01, DB-03, CAMP-04, DB-02.
--
-- On production, do NOT let `migrate deploy` build these: a plain CREATE INDEX
-- blocks writes to the 1M-row items table while it runs. Build each one by hand
-- first, outside a transaction, with the same name and CONCURRENTLY:
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS "items_browse_idx" ON ... ;
-- check none is left invalid:
--   SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
-- then mark this migration as applied:
--   npx prisma migrate resolve --applied 20261213122000_browse_and_fk_indexes
-- With IF NOT EXISTS, running this file afterwards is a no-op.

-- Browse (column order matches ORDER BY "sortRank", "createdAt" DESC, id DESC)
CREATE INDEX IF NOT EXISTS "items_browse_idx" ON "uniShare"."items"("sortRank", "createdAt" DESC, "id" DESC) WHERE (status = 'AVAILABLE');
CREATE INDEX IF NOT EXISTS "items_browse_cat_idx" ON "uniShare"."items"("category", "sortRank", "createdAt" DESC, "id" DESC) WHERE (status = 'AVAILABLE');
CREATE INDEX IF NOT EXISTS "items_browse_campus_idx" ON "uniShare"."items"("campusId", "sortRank", "createdAt" DESC, "id" DESC) WHERE (status = 'AVAILABLE');

-- Foreign keys and lookups (Postgres does not index foreign keys by itself)
CREATE INDEX IF NOT EXISTS "items_owner_idx" ON "uniShare"."items"("ownerId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "rentals_item_status_idx" ON "uniShare"."rentals"("itemId", "status");
CREATE INDEX IF NOT EXISTS "rentals_renter_idx" ON "uniShare"."rentals"("renterId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "rentals_owner_idx" ON "uniShare"."rentals"("ownerId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "payments_rental_status_idx" ON "uniShare"."payments"("rentalId", "status");
CREATE INDEX IF NOT EXISTS "refresh_tokens_user_idx" ON "uniShare"."refresh_tokens"("EndUserId", "revoked");
CREATE INDEX IF NOT EXISTS "EndUsers_campusId_idx" ON "uniShare"."EndUsers"("campusId");

ANALYZE "uniShare"."items";
