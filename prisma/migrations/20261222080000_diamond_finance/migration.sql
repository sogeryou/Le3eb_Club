-- AlterEnum
ALTER TYPE "AssetLedgerEntryCategory" ADD VALUE 'EXCHANGE';

-- AlterEnum
ALTER TYPE "AssetLedgerEntryReferenceType" ADD VALUE 'EXCHANGE';

-- AlterEnum
ALTER TYPE "AssetLotSourceType" ADD VALUE 'EXCHANGE';

-- AlterEnum
ALTER TYPE "AssetAllocationEdgeEdgeType" ADD VALUE 'EXCHANGE';

-- AlterEnum
ALTER TYPE "AssetAllocationEdgeTargetType" ADD VALUE 'EXCHANGE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WithdrawalRequestStatus" ADD VALUE 'CANCELLED';
ALTER TYPE "WithdrawalRequestStatus" ADD VALUE 'PAID';

-- AlterTable
ALTER TABLE "WithdrawalRequest" ADD COLUMN     "cancelledAt" DOUBLE PRECISION,
ADD COLUMN     "paidAt" DOUBLE PRECISION,
ADD COLUMN     "paidBy" TEXT,
ADD COLUMN     "policyId" TEXT,
ADD COLUMN     "rules" JSONB;

-- CreateTable
CREATE TABLE "DiamondPolicy" (
    "id" TEXT NOT NULL,
    "version" DOUBLE PRECISION NOT NULL,
    "rules" JSONB NOT NULL,
    "actorId" TEXT NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "DiamondPolicy_pkey" PRIMARY KEY ("id")
);

-- Preserve the existing sandbox quote field on snapshot import.
ALTER TABLE "RechargeOrder" ADD COLUMN "bonus" DOUBLE PRECISION;
