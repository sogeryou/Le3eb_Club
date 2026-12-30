CREATE TABLE "SavedPayoutAccount" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "envelope" TEXT NOT NULL
);
ALTER TABLE "WithdrawalRequest" ADD COLUMN "accountSnapshot" TEXT, ADD COLUMN "sealedReference" TEXT;
