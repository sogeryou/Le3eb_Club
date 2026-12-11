-- Owner CODEOWNERS review required. Additive mirror migration; JSON remains authoritative.
ALTER TYPE "WalletTransactionType" ADD VALUE IF NOT EXISTS 'ACCOUNT_FORFEIT';
DO $$ BEGIN
  CREATE TYPE "WalletTransactionCurrency" AS ENUM ('COIN', 'DIAMOND');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
ALTER TABLE "WalletTransaction" ADD COLUMN IF NOT EXISTS "currency" "WalletTransactionCurrency";
ALTER TABLE "WalletTransaction" ADD COLUMN IF NOT EXISTS "giftedAmount" DECIMAL(30,12);
ALTER TABLE "WalletTransaction" ADD COLUMN IF NOT EXISTS "giftedBalanceAfter" DECIMAL(30,12);
ALTER TABLE "Wallet" ADD COLUMN IF NOT EXISTS "giftedBalance" DECIMAL(30,12);
ALTER TABLE "User" ADD COLUMN "authVersion" DOUBLE PRECISION;
ALTER TABLE "User" ADD COLUMN "deletion" JSONB;
ALTER TABLE "Session" ADD COLUMN "authVersion" DOUBLE PRECISION;
