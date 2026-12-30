-- Only for an unused expansion. Keep later enum members introduced by other migrations.
BEGIN;
LOCK TABLE "WithdrawalRequest", "SystemNotification" IN ACCESS EXCLUSIVE MODE;
DO $$
DECLARE
  labels text;
BEGIN
  IF EXISTS (SELECT 1 FROM "WithdrawalRequest" WHERE status::text IN ('IN_TRANSIT','FAILED_RETURNED','FAILED_NOT_SENT')
    OR "sentAt" IS NOT NULL OR "sentBy" IS NOT NULL OR "orderRefFingerprint" IS NOT NULL
    OR "failedAt" IS NOT NULL OR "failedBy" IS NOT NULL OR confirmation IS NOT NULL)
    OR EXISTS (SELECT 1 FROM "SystemNotification" WHERE kind::text = 'WITHDRAWAL_FAILED') THEN
    RAISE EXCEPTION 'Retain the populated manual payout schema';
  END IF;
  SELECT string_agg(quote_literal(enumlabel), ', ' ORDER BY enumsortorder) INTO labels
    FROM pg_enum WHERE enumtypid = '"WithdrawalRequestStatus"'::regtype
    AND enumlabel NOT IN ('IN_TRANSIT','FAILED_RETURNED','FAILED_NOT_SENT');
  ALTER TYPE "WithdrawalRequestStatus" RENAME TO "WithdrawalRequestStatusExpanded";
  EXECUTE 'CREATE TYPE "WithdrawalRequestStatus" AS ENUM (' || labels || ')';
  ALTER TABLE "WithdrawalRequest" ALTER COLUMN status TYPE "WithdrawalRequestStatus" USING status::text::"WithdrawalRequestStatus";
  DROP TYPE "WithdrawalRequestStatusExpanded";
  SELECT string_agg(quote_literal(enumlabel), ', ' ORDER BY enumsortorder) INTO labels
    FROM pg_enum WHERE enumtypid = '"SystemNotificationKind"'::regtype AND enumlabel <> 'WITHDRAWAL_FAILED';
  ALTER TYPE "SystemNotificationKind" RENAME TO "SystemNotificationKindExpanded";
  EXECUTE 'CREATE TYPE "SystemNotificationKind" AS ENUM (' || labels || ')';
  ALTER TABLE "SystemNotification" ALTER COLUMN kind TYPE "SystemNotificationKind" USING kind::text::"SystemNotificationKind";
  DROP TYPE "SystemNotificationKindExpanded";
END $$;
ALTER TABLE "WithdrawalRequest" DROP COLUMN "sentAt", DROP COLUMN "sentBy", DROP COLUMN "orderRefFingerprint",
  DROP COLUMN "failedAt", DROP COLUMN "failedBy", DROP COLUMN confirmation;
DROP TYPE "WithdrawalRequestConfirmation";
COMMIT;
