-- ADM-12: a read-only admin login for visitors.
--
-- A constant default makes ADD COLUMN a catalog-only change on Postgres 11+:
-- no table rewrite, so writes to "EndUsers" are not blocked.
-- Mark the demo account by hand:
--   UPDATE "uniShare"."EndUsers" SET "isDemoAdmin" = true WHERE "email" = '<demo admin email>';
ALTER TABLE "uniShare"."EndUsers" ADD COLUMN IF NOT EXISTS "isDemoAdmin" BOOLEAN NOT NULL DEFAULT false;
