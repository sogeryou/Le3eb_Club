-- CreateEnum
CREATE TYPE "AssetLedgerEntryCategory" AS ENUM ('RECHARGE', 'DEBT_REPAY', 'ORDER_HOLD', 'ORDER_RELEASE', 'ORDER_PAY', 'REWARD_GRANT', 'ADMIN_ADJUST', 'REGION_CLEAR', 'ACCOUNT_FORFEIT', 'ORDER_INCOME', 'GIFT_SEND', 'GIFT_INCOME', 'REWARD_CLAWBACK', 'REFUND_CLAWBACK', 'STORE_REFUND_NOTICE', 'WITHDRAW_HOLD', 'WITHDRAW_RELEASE', 'WITHDRAW_SETTLE', 'OPENING_MIGRATION');

-- CreateEnum
CREATE TYPE "AssetLedgerEntryBalanceEffect" AS ENUM ('NONE', 'POSTED');

-- CreateEnum
CREATE TYPE "AssetLedgerEntryCurrency" AS ENUM ('COIN', 'DIAMOND');

-- CreateEnum
CREATE TYPE "AssetLedgerEntryReferenceType" AS ENUM ('RECHARGE', 'REFUND', 'ORDER', 'GIFT', 'REWARD', 'DEBT', 'WITHDRAWAL', 'REGION_REQUEST', 'ACCOUNT_DELETION', 'ADMIN_ACTION', 'MIGRATION');

-- CreateEnum
CREATE TYPE "AssetLotAssetType" AS ENUM ('COIN', 'DIAMOND');

-- CreateEnum
CREATE TYPE "AssetLotBucket" AS ENUM ('DIAMOND', 'PURCHASED', 'GIFTED');

-- CreateEnum
CREATE TYPE "AssetLotSourceType" AS ENUM ('RECHARGE', 'REWARD_GRANT', 'ORDER_INCOME', 'GIFT_INCOME', 'OPENING_MIGRATION', 'VOUCHER', 'ADMIN_PURCHASED', 'ADMIN_GIFTED', 'ADMIN_DIAMOND');

-- CreateEnum
CREATE TYPE "AssetAllocationEdgeEdgeType" AS ENUM ('DEBT_REPAY', 'REGION_CLEAR', 'ACCOUNT_FORFEIT', 'REWARD_CLAWBACK', 'WITHDRAW_HOLD', 'WITHDRAW_RELEASE', 'WITHDRAW_SETTLE', 'HOLD', 'HOLD_RELEASE', 'SPEND_ORDER', 'SPEND_GIFT', 'MINT_DIAMOND', 'REWARD_LINK', 'REFUND_RECLAIM', 'REFUND_EXPOSURE', 'ADMIN_DEDUCT');

-- CreateEnum
CREATE TYPE "AssetAllocationEdgeTargetType" AS ENUM ('REFUND', 'ADMIN_ADJUST', 'ORDER', 'GIFT', 'REWARD', 'DEBT', 'WITHDRAWAL', 'ACCOUNT_DELETION', 'REGION_TRANSFER');

-- CreateEnum
CREATE TYPE "DebtObligationStatus" AS ENUM ('OPEN', 'PARTIALLY_REPAID', 'SETTLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WalletTransactionType" ADD VALUE 'DEBT_REPAY';
ALTER TYPE "WalletTransactionType" ADD VALUE 'REWARD_GRANT';

-- AlterTable
ALTER TABLE "Wallet" ADD COLUMN     "frozenGifted" DECIMAL(30,12),
ADD COLUMN     "frozenPurchased" DECIMAL(30,12),
ADD COLUMN     "purchasedAvailable" DECIMAL(30,12),
ADD COLUMN     "recoverableDebt" DECIMAL(30,12);

-- AlterTable
ALTER TABLE "WalletTransaction" ADD COLUMN     "remainingDebtAfter" DECIMAL(30,12),
ADD COLUMN     "repaidDebtAmount" DECIMAL(30,12);

-- AlterTable
ALTER TABLE "DiamondWallet" ADD COLUMN     "frozenBalance" DECIMAL(30,12);

-- CreateTable
CREATE TABLE "AssetLedgerEntry" (
    "id" TEXT NOT NULL,
    "seq" DOUBLE PRECISION NOT NULL,
    "txGroupId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "category" "AssetLedgerEntryCategory" NOT NULL,
    "balanceEffect" "AssetLedgerEntryBalanceEffect" NOT NULL,
    "currency" "AssetLedgerEntryCurrency" NOT NULL,
    "deltas" JSONB NOT NULL,
    "snapshotsAfter" JSONB NOT NULL,
    "referenceType" "AssetLedgerEntryReferenceType" NOT NULL,
    "referenceId" TEXT NOT NULL,
    "reversalOfEntryId" TEXT,
    "description" TEXT NOT NULL,
    "actorId" TEXT,
    "timestamp" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "AssetLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetLot" (
    "id" TEXT NOT NULL,
    "seq" DOUBLE PRECISION NOT NULL,
    "userId" TEXT NOT NULL,
    "assetType" "AssetLotAssetType" NOT NULL,
    "bucket" "AssetLotBucket" NOT NULL,
    "sourceType" "AssetLotSourceType" NOT NULL,
    "sourceRefId" TEXT NOT NULL,
    "originLedgerEntryId" TEXT NOT NULL,
    "initialAmount" DECIMAL(30,12) NOT NULL,
    "remainingAmount" DECIMAL(30,12) NOT NULL,
    "heldAmount" DECIMAL(30,12) NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "refundedAt" DOUBLE PRECISION,

    CONSTRAINT "AssetLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetAllocationEdge" (
    "id" TEXT NOT NULL,
    "seq" DOUBLE PRECISION NOT NULL,
    "txGroupId" TEXT NOT NULL,
    "ledgerEntryId" TEXT NOT NULL,
    "edgeType" "AssetAllocationEdgeEdgeType" NOT NULL,
    "fromLotId" TEXT NOT NULL,
    "toLotId" TEXT,
    "targetType" "AssetAllocationEdgeTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "amount" DECIMAL(30,12) NOT NULL,
    "derivedAmount" DECIMAL(30,12),
    "policyId" TEXT,
    "createdAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "AssetAllocationEdge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DebtObligation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "originRefundEntryId" TEXT NOT NULL,
    "rechargeOrderId" TEXT NOT NULL,
    "originLotId" TEXT NOT NULL,
    "principalAmount" DECIMAL(30,12) NOT NULL,
    "repaidAmount" DECIMAL(30,12) NOT NULL,
    "remainingAmount" DECIMAL(30,12) NOT NULL,
    "status" "DebtObligationStatus" NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "settledAt" DOUBLE PRECISION,

    CONSTRAINT "DebtObligation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssetLedgerEntry_seq_key" ON "AssetLedgerEntry"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "AssetLedgerEntry_idempotencyKey_key" ON "AssetLedgerEntry"("idempotencyKey");

-- CreateIndex
CREATE INDEX "AssetLedgerEntry_userId_idx" ON "AssetLedgerEntry"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AssetLot_seq_key" ON "AssetLot"("seq");

-- CreateIndex
CREATE INDEX "AssetLot_userId_idx" ON "AssetLot"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AssetAllocationEdge_seq_key" ON "AssetAllocationEdge"("seq");

-- CreateIndex
CREATE INDEX "DebtObligation_userId_idx" ON "DebtObligation"("userId");
