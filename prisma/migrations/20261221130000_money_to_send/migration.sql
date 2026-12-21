-- Slice 7: money to send (F2, F3, F5 to F7, C1, C6).
--
-- 1. refunds: every refund the platform owes, one per payment, in the admin
--    "money to send" queue until an admin marks it SENT with a reference.
--    Payments already flagged NEEDS_REFUND (late payments, amount
--    mismatches) are copied in as OWED refunds of their full amount.
-- 2. payout_accounts: where a lender is paid (F7).
-- 3. payouts and payout_lines: the weekly lender batch (F6). A payout line is
--    keyed by its rental, so no rental's lender money is paid twice.
-- 4. Ledger types PLATFORM_RENT and PLATFORM_DEPOSIT: a platform item's rent
--    and kept deposit are platform revenue, with no commission (F3).
-- 5. Admin audit actions and targets for the above.
--
-- Rollback (enum values cannot be dropped; they stay unused):
--   DROP TABLE "uniShare"."payout_lines", "uniShare"."payouts",
--     "uniShare"."payout_accounts", "uniShare"."refunds";
--   DROP TYPE "uniShare"."PayoutMethod", "uniShare"."RefundReason", "uniShare"."SendStatus";
-- CreateEnum
CREATE TYPE "uniShare"."SendStatus" AS ENUM ('OWED', 'SENT');

-- CreateEnum
CREATE TYPE "uniShare"."RefundReason" AS ENUM ('CANCELLED', 'LATE_PAYMENT', 'AMOUNT_MISMATCH', 'DEPOSIT');

-- CreateEnum
CREATE TYPE "uniShare"."PayoutMethod" AS ENUM ('TELEBIRR', 'CBE_BIRR', 'BANK');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "uniShare"."LedgerEntryType" ADD VALUE 'PLATFORM_RENT';
ALTER TYPE "uniShare"."LedgerEntryType" ADD VALUE 'PLATFORM_DEPOSIT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "uniShare"."AdminAction" ADD VALUE 'REFUND_SEND';
ALTER TYPE "uniShare"."AdminAction" ADD VALUE 'PAYOUT_BATCH';
ALTER TYPE "uniShare"."AdminAction" ADD VALUE 'PAYOUT_SEND';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "uniShare"."AdminTarget" ADD VALUE 'REFUND';
ALTER TYPE "uniShare"."AdminTarget" ADD VALUE 'PAYOUT';

-- CreateTable
CREATE TABLE "uniShare"."refunds" (
    "id" TEXT NOT NULL,
    "rentalId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" "uniShare"."RefundReason" NOT NULL,
    "status" "uniShare"."SendStatus" NOT NULL DEFAULT 'OWED',
    "reference" TEXT,
    "sentById" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "uniShare"."payout_accounts" (
    "userId" TEXT NOT NULL,
    "method" "uniShare"."PayoutMethod" NOT NULL,
    "accountName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "bankName" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payout_accounts_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "uniShare"."payouts" (
    "id" TEXT NOT NULL,
    "lenderId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "status" "uniShare"."SendStatus" NOT NULL DEFAULT 'OWED',
    "reference" TEXT,
    "sentById" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "uniShare"."payout_lines" (
    "rentalId" TEXT NOT NULL,
    "payoutId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "payout_lines_pkey" PRIMARY KEY ("rentalId")
);

-- CreateIndex
CREATE UNIQUE INDEX "refunds_paymentId_key" ON "uniShare"."refunds"("paymentId");

-- CreateIndex
CREATE INDEX "refunds_status_idx" ON "uniShare"."refunds"("status", "createdAt");

-- CreateIndex
CREATE INDEX "refunds_rental_idx" ON "uniShare"."refunds"("rentalId");

-- CreateIndex
CREATE INDEX "payouts_status_idx" ON "uniShare"."payouts"("status", "createdAt");

-- CreateIndex
CREATE INDEX "payouts_lender_idx" ON "uniShare"."payouts"("lenderId");

-- CreateIndex
CREATE INDEX "payout_lines_payout_idx" ON "uniShare"."payout_lines"("payoutId");

-- AddForeignKey
ALTER TABLE "uniShare"."refunds" ADD CONSTRAINT "refunds_rentalId_fkey" FOREIGN KEY ("rentalId") REFERENCES "uniShare"."rentals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uniShare"."refunds" ADD CONSTRAINT "refunds_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "uniShare"."payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uniShare"."payout_accounts" ADD CONSTRAINT "payout_accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "uniShare"."EndUsers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uniShare"."payouts" ADD CONSTRAINT "payouts_lenderId_fkey" FOREIGN KEY ("lenderId") REFERENCES "uniShare"."EndUsers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uniShare"."payout_lines" ADD CONSTRAINT "payout_lines_rentalId_fkey" FOREIGN KEY ("rentalId") REFERENCES "uniShare"."rentals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uniShare"."payout_lines" ADD CONSTRAINT "payout_lines_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "uniShare"."payouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "uniShare"."refunds" ADD CONSTRAINT "refunds_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "uniShare"."payouts" ADD CONSTRAINT "payouts_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "uniShare"."payout_lines" ADD CONSTRAINT "payout_lines_amount_positive" CHECK ("amount" > 0);

-- A sent refund or payout says who sent it, when, and the reference.
ALTER TABLE "uniShare"."refunds" ADD CONSTRAINT "refunds_sent_complete" CHECK (
  "status" = 'OWED' OR ("reference" IS NOT NULL AND "sentById" IS NOT NULL AND "sentAt" IS NOT NULL)
);
ALTER TABLE "uniShare"."payouts" ADD CONSTRAINT "payouts_sent_complete" CHECK (
  "status" = 'OWED' OR ("reference" IS NOT NULL AND "sentById" IS NOT NULL AND "sentAt" IS NOT NULL)
);

-- Payments an admin was already asked to refund join the queue.
INSERT INTO "uniShare"."refunds" ("id", "rentalId", "paymentId", "amount", "reason", "createdAt")
SELECT
  'rf_' || p."id",
  p."rentalId",
  p."id",
  p."amount",
  CASE WHEN p."metadata"->>'review_reason' = 'amount_mismatch'
    THEN 'AMOUNT_MISMATCH'::"uniShare"."RefundReason"
    ELSE 'LATE_PAYMENT'::"uniShare"."RefundReason"
  END,
  p."updatedAt"
FROM "uniShare"."payments" p
WHERE p."status" = 'NEEDS_REFUND' AND p."amount" > 0;
