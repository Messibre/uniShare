-- Slice 4: payment against a hold (F1, F4, F9).
--
-- 1. Payments store the rent and the deposit apart. Both are nullable, so
--    rows written before this migration need no backfill; they stay NULL.
--    payments_parts_sum holds the parts to the total whenever they are set.
-- 2. ledger_entries: every money movement on a rental, append-only. Every
--    entry type later slices need is created now. The idempotency key is
--    unique, so a replayed webhook cannot write an entry twice. A trigger
--    refuses UPDATE and DELETE: a mistake is corrected with a new entry.
--    The foreign keys RESTRICT, so a rental or payment with entries cannot
--    be hard-deleted.
--
-- Rollback (drops the ledger's history; export it first):
--   DROP TABLE "uniShare"."ledger_entries";
--   DROP FUNCTION "uniShare"."ledger_entries_append_only"();
--   DROP TYPE "uniShare"."LedgerParty";
--   DROP TYPE "uniShare"."LedgerEntryType";
--   ALTER TABLE "uniShare"."payments" DROP CONSTRAINT IF EXISTS "payments_parts_sum";
--   ALTER TABLE "uniShare"."payments" DROP COLUMN "rentAmount", DROP COLUMN "depositAmount";

-- CreateEnum
CREATE TYPE "uniShare"."LedgerEntryType" AS ENUM ('RENT_RECEIVED', 'DEPOSIT_RECEIVED', 'PROCESSOR_FEE', 'REFUND_OWED', 'REFUND_SENT', 'DEPOSIT_RELEASED', 'DEPOSIT_TO_LENDER', 'COMMISSION', 'LENDER_EARNING', 'PAYOUT_SENT');

-- CreateEnum
CREATE TYPE "uniShare"."LedgerParty" AS ENUM ('PLATFORM', 'LENDER', 'BORROWER');

-- AlterTable
ALTER TABLE "uniShare"."payments" ADD COLUMN     "depositAmount" DECIMAL(12,2),
ADD COLUMN     "rentAmount" DECIMAL(12,2);

-- CreateTable
CREATE TABLE "uniShare"."ledger_entries" (
    "id" TEXT NOT NULL,
    "rentalId" TEXT NOT NULL,
    "paymentId" TEXT,
    "type" "uniShare"."LedgerEntryType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "party" "uniShare"."LedgerParty" NOT NULL,
    "partyUserId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ledger_entries_idempotencyKey_key" ON "uniShare"."ledger_entries"("idempotencyKey");

-- CreateIndex
CREATE INDEX "ledger_entries_rental_idx" ON "uniShare"."ledger_entries"("rentalId", "createdAt");

-- CreateIndex
CREATE INDEX "ledger_entries_payment_idx" ON "uniShare"."ledger_entries"("paymentId");

-- CreateIndex
CREATE INDEX "ledger_entries_party_idx" ON "uniShare"."ledger_entries"("partyUserId", "type");

-- AddForeignKey
ALTER TABLE "uniShare"."ledger_entries" ADD CONSTRAINT "ledger_entries_rentalId_fkey" FOREIGN KEY ("rentalId") REFERENCES "uniShare"."rentals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uniShare"."ledger_entries" ADD CONSTRAINT "ledger_entries_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "uniShare"."payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "uniShare"."payments"
  ADD CONSTRAINT "payments_parts_sum" CHECK (
    ("rentAmount" IS NULL AND "depositAmount" IS NULL)
    OR ("rentAmount" >= 0 AND "depositAmount" >= 0 AND "rentAmount" + "depositAmount" = "amount")
  );

ALTER TABLE "uniShare"."ledger_entries"
  ADD CONSTRAINT "ledger_entries_amount_nonzero" CHECK ("amount" <> 0);
ALTER TABLE "uniShare"."ledger_entries"
  ADD CONSTRAINT "ledger_entries_party_user" CHECK (("party" = 'PLATFORM') = ("partyUserId" IS NULL));

CREATE FUNCTION "uniShare"."ledger_entries_append_only"() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries is append-only: record a correcting entry instead';
END;
$$;

CREATE TRIGGER "ledger_entries_append_only"
  BEFORE UPDATE OR DELETE ON "uniShare"."ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION "uniShare"."ledger_entries_append_only"();
