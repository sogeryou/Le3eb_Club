BEGIN;
LOCK TABLE "SavedPayoutAccount", "WithdrawalRequest" IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "SavedPayoutAccount") OR EXISTS (
    SELECT 1 FROM "WithdrawalRequest" WHERE "accountSnapshot" IS NOT NULL OR "sealedReference" IS NOT NULL
      OR "orderRefFingerprint" LIKE '%:%') THEN
    RAISE EXCEPTION 'Keep compatible account and fingerprint readers';
  END IF;
END $$;
ALTER TABLE "WithdrawalRequest" DROP COLUMN "accountSnapshot", DROP COLUMN "sealedReference";
DROP TABLE "SavedPayoutAccount";
COMMIT;
