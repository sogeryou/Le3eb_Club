ALTER TYPE "WithdrawalRequestStatus" ADD VALUE 'IN_TRANSIT';
ALTER TYPE "WithdrawalRequestStatus" ADD VALUE 'FAILED_NOT_SENT';
ALTER TYPE "WithdrawalRequestStatus" ADD VALUE 'FAILED_RETURNED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'WITHDRAWAL_FAILED' BEFORE 'TICKET_REPLY';
CREATE TYPE "WithdrawalRequestConfirmation" AS ENUM ('CHAIN_SUCCESS','RECEIVED');
ALTER TABLE "WithdrawalRequest" ADD COLUMN "sentAt" DOUBLE PRECISION,
  ADD COLUMN "sentBy" TEXT,
  ADD COLUMN "orderRefFingerprint" TEXT,
  ADD COLUMN "failedAt" DOUBLE PRECISION,
  ADD COLUMN "failedBy" TEXT,
  ADD COLUMN "confirmation" "WithdrawalRequestConfirmation";
