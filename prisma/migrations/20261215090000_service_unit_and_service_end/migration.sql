-- Additive only: two nullable columns, no backfill. Existing rows read as hour / derived end time in the application.
-- Rollback: ALTER TABLE "Companion" DROP COLUMN "serviceUnit"; ALTER TABLE "Order" DROP COLUMN "serviceEndedAt";
ALTER TABLE "Companion" ADD COLUMN "serviceUnit" TEXT;
ALTER TABLE "Order" ADD COLUMN "serviceEndedAt" DOUBLE PRECISION;
