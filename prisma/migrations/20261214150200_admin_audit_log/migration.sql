-- ADM-03: one row per admin change, written in the same transaction as the
-- change. A new, empty table, so nothing here locks existing rows.
--
-- Rollback: DROP TABLE "uniShare"."admin_audit_logs";
--           DROP TYPE "uniShare"."AdminAction"; DROP TYPE "uniShare"."AdminTarget";

-- CreateEnum
CREATE TYPE "uniShare"."AdminAction" AS ENUM ('USER_VERIFY', 'USER_UNVERIFY', 'USER_DELETE', 'ITEM_CREATE', 'ITEM_REMOVE', 'RENTAL_DELETE');

-- CreateEnum
CREATE TYPE "uniShare"."AdminTarget" AS ENUM ('USER', 'ITEM', 'RENTAL');

-- CreateTable
CREATE TABLE IF NOT EXISTS "uniShare"."admin_audit_logs" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "action" "uniShare"."AdminAction" NOT NULL,
    "targetType" "uniShare"."AdminTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "admin_audit_logs_created_idx" ON "uniShare"."admin_audit_logs"("createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "admin_audit_logs_target_idx" ON "uniShare"."admin_audit_logs"("targetType", "targetId");

-- AddForeignKey
ALTER TABLE "uniShare"."admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "uniShare"."EndUsers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

