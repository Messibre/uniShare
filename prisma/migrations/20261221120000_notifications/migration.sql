-- In-app notifications for rental events (N1). New table and enum only, so
-- no existing row changes.
--
-- Rollback: DROP TABLE "uniShare"."notifications"; DROP TYPE "uniShare"."NotificationType";

-- CreateEnum
CREATE TYPE "uniShare"."NotificationType" AS ENUM ('REQUEST_RECEIVED', 'REQUEST_APPROVED', 'REQUEST_DECLINED', 'REQUEST_EXPIRED', 'HOLD_EXPIRING', 'BOOKING_CONFIRMED', 'HANDED_OVER', 'RETURN_STARTED', 'DISPUTE_OPENED', 'RENTAL_COMPLETED', 'RENTAL_CANCELLED');

-- CreateTable
CREATE TABLE "uniShare"."notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "uniShare"."NotificationType" NOT NULL,
    "rentalId" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notifications_dedupeKey_key" ON "uniShare"."notifications"("dedupeKey");

-- CreateIndex
CREATE INDEX "notifications_user_unread_idx" ON "uniShare"."notifications"("userId", "readAt");

-- CreateIndex
CREATE INDEX "notifications_user_created_idx" ON "uniShare"."notifications"("userId", "createdAt" DESC, "id" DESC);

-- AddForeignKey
ALTER TABLE "uniShare"."notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "uniShare"."EndUsers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "uniShare"."notifications" ADD CONSTRAINT "notifications_rentalId_fkey" FOREIGN KEY ("rentalId") REFERENCES "uniShare"."rentals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

