-- PAY-05: money that arrives for a cancelled or already paid rental.
-- ADD VALUE is instant and leaves existing rows untouched.
ALTER TYPE "uniShare"."PaymentStatus" ADD VALUE IF NOT EXISTS 'NEEDS_REFUND';
