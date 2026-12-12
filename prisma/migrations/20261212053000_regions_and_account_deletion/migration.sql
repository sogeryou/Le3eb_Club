-- CreateEnum
CREATE TYPE "RegionChangeRequestFrom" AS ENUM ('ar', 'tr', 'en');

-- CreateEnum
CREATE TYPE "RegionChangeRequestTarget" AS ENUM ('ar', 'tr', 'en');

-- CreateEnum
CREATE TYPE "RegionChangeRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "HomeBannerRegion" AS ENUM ('ar', 'tr', 'en');

-- CreateEnum
CREATE TYPE "WalletTransactionBalanceEffect" AS ENUM ('NONE');

-- CreateEnum
CREATE TYPE "WalletTransactionCurrency" AS ENUM ('COIN', 'DIAMOND');

-- CreateEnum
CREATE TYPE "UserRegion" AS ENUM ('ar', 'tr', 'en');

-- CreateEnum
CREATE TYPE "CompanionRegion" AS ENUM ('ar', 'tr', 'en');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WalletTransactionType" ADD VALUE 'REGION_CLEAR';
ALTER TYPE "WalletTransactionType" ADD VALUE 'ACCOUNT_FORFEIT';
ALTER TYPE "WalletTransactionType" ADD VALUE 'STORE_REFUND';

-- AlterEnum
ALTER TYPE "RiskEventType" ADD VALUE 'ACCOUNT_DELETION_CONFLICT';

-- AlterTable
ALTER TABLE "CommunityPost" ADD COLUMN     "accountDeletedAt" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "HomeBanner" ADD COLUMN     "region" "HomeBannerRegion";

-- AlterTable
ALTER TABLE "RechargeOrder" ADD COLUMN     "storeRefundEvents" JSONB;

-- AlterTable
ALTER TABLE "Wallet" ADD COLUMN     "giftedBalance" DECIMAL(30,12),
ADD COLUMN     "purchasedBalance" DECIMAL(30,12),
ADD COLUMN     "purchasedDebt" DECIMAL(30,12),
ADD COLUMN     "spendingBlockedByDebt" BOOLEAN;

-- AlterTable
ALTER TABLE "WalletTransaction" ADD COLUMN     "balanceEffect" "WalletTransactionBalanceEffect",
ADD COLUMN     "currency" "WalletTransactionCurrency",
ADD COLUMN     "giftedAmount" DECIMAL(30,12),
ADD COLUMN     "giftedBalanceAfter" DECIMAL(30,12);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "authVersion" DOUBLE PRECISION,
ADD COLUMN     "deletion" JSONB,
ADD COLUMN     "deletionReview" JSONB,
ADD COLUMN     "nationality" TEXT,
ADD COLUMN     "region" "UserRegion",
ADD COLUMN     "regionDecision" JSONB,
ADD COLUMN     "regionReviewRequired" BOOLEAN,
ADD COLUMN     "regionRevision" DOUBLE PRECISION,
ADD COLUMN     "regionStreak" JSONB,
ADD COLUMN     "systemLanguage" TEXT;

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "authVersion" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Companion" ADD COLUMN     "region" "CompanionRegion",
ADD COLUMN     "serviceLanguage" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "coinSplit" JSONB;

-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "accountDeletedAt" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "RegionChangeRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "from" "RegionChangeRequestFrom",
    "target" "RegionChangeRequestTarget" NOT NULL,
    "reason" TEXT NOT NULL,
    "waiveDiamonds" BOOLEAN NOT NULL,
    "acknowledgedAssetLoss" BOOLEAN NOT NULL,
    "snapshot" JSONB NOT NULL,
    "status" "RegionChangeRequestStatus" NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "expiresAt" DOUBLE PRECISION NOT NULL,
    "reviewedAt" DOUBLE PRECISION,
    "reviewedBy" TEXT,
    "reviewReason" TEXT,

    CONSTRAINT "RegionChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RegionChangeRequest_userId_idx" ON "RegionChangeRequest"("userId");

-- AddForeignKey
ALTER TABLE "RegionChangeRequest" ADD CONSTRAINT "RegionChangeRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

