-- When the item actually came back. Returning used to overwrite endDate with
-- the return time; endDate now stays the agreed end date. A nullable column
-- with no default, so adding it does not rewrite the table.
--
-- Backfill: past returns get the time of their RETURNED status log. Their
-- endDate already holds that time and the agreed date is not recoverable.
--
-- Rollback: ALTER TABLE "uniShare"."rentals" DROP COLUMN "returnedAt";

-- AlterTable
ALTER TABLE "uniShare"."rentals" ADD COLUMN     "returnedAt" TIMESTAMP(3);

UPDATE "uniShare"."rentals" AS r
SET "returnedAt" = l."returnedAt"
FROM (
  SELECT "rentalId", MAX("createdAt") AS "returnedAt"
  FROM "uniShare"."rental_status_logs"
  WHERE "newStatus" = 'RETURNED'
  GROUP BY "rentalId"
) AS l
WHERE l."rentalId" = r."id"
  AND r."status" = 'RETURNED'
  AND r."returnedAt" IS NULL;
