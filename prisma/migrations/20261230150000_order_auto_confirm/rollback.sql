-- Only for an unused mirror expansion. Never discard live deadlines or delivery history.
BEGIN;
LOCK TABLE "Order", "SystemNotification" IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Order" WHERE "autoConfirmAt" IS NOT NULL OR "completionReminderSentAt" IS NOT NULL)
     OR EXISTS (SELECT 1 FROM "SystemNotification" WHERE "orderEvent"::text = 'COMPLETION_REMINDER') THEN
    RAISE EXCEPTION 'Retain populated mirror fields and compatible import tooling';
  END IF;
END $$;
ALTER TABLE "Order" DROP COLUMN "autoConfirmAt", DROP COLUMN "completionReminderSentAt";
ALTER TYPE "SystemNotificationOrderEvent" RENAME TO "SystemNotificationOrderEventWithReminder";
CREATE TYPE "SystemNotificationOrderEvent" AS ENUM
  ('CREATED','ACCEPTED','BUYER_READY','COMPANION_READY','IN_SERVICE','AWAITING_COMPLETION','COMPLETED','CANCELLED','DISPUTED');
ALTER TABLE "SystemNotification" ALTER COLUMN "orderEvent" TYPE "SystemNotificationOrderEvent"
  USING "orderEvent"::text::"SystemNotificationOrderEvent";
DROP TYPE "SystemNotificationOrderEventWithReminder";
COMMIT;
