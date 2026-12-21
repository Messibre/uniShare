-- Slice 4: payment against a hold (F1).
--
-- Payments store the rent and the deposit apart. Both are nullable, so rows
-- written before this migration need no backfill; they stay NULL.
-- The check holds the parts to the total whenever they are set.
--
-- Rollback:
--   ALTER TABLE "uniShare"."payments" DROP CONSTRAINT IF EXISTS "payments_parts_sum";
--   ALTER TABLE "uniShare"."payments" DROP COLUMN "rentAmount", DROP COLUMN "depositAmount";

-- AlterTable
ALTER TABLE "uniShare"."payments" ADD COLUMN     "depositAmount" DECIMAL(12,2),
ADD COLUMN     "rentAmount" DECIMAL(12,2);

ALTER TABLE "uniShare"."payments"
  ADD CONSTRAINT "payments_parts_sum" CHECK (
    ("rentAmount" IS NULL AND "depositAmount" IS NULL)
    OR ("rentAmount" >= 0 AND "depositAmount" >= 0 AND "rentAmount" + "depositAmount" = "amount")
  );
