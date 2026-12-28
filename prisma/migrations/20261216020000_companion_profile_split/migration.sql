-- Additive only (Agency Card 1, schema v17): splits Companion identity -> CompanionGame -> CompanionService,
-- adds GameServicePolicy & PlayerIdempotencyRecord tables, and adds optional columns on Companion & Order.
-- Historical orders are never modified.
-- Rollback:
--   DROP TABLE "PlayerIdempotencyRecord";
--   DROP TABLE "GameServicePolicy";
--   DROP TABLE "CompanionService";
--   DROP TABLE "CompanionGame";
--   ALTER TABLE "Order" DROP COLUMN "serviceId", DROP COLUMN "gameId";
--   ALTER TABLE "Companion" DROP COLUMN "suspendedReason", DROP COLUMN "suspended", DROP COLUMN "firstApprovedAt";
--   DROP TYPE "CompanionServiceUnit";
--   DROP TYPE "CompanionGameStatus";

-- CreateEnum
CREATE TYPE "CompanionGameStatus" AS ENUM ('APPROVED', 'REJECTED', 'PENDING_REVIEW', 'REMOVED');

-- CreateEnum
CREATE TYPE "CompanionServiceUnit" AS ENUM ('hour', 'match');

-- AlterTable
ALTER TABLE "Companion" ADD COLUMN     "firstApprovedAt" DOUBLE PRECISION,
ADD COLUMN     "suspended" BOOLEAN,
ADD COLUMN     "suspendedReason" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "gameId" TEXT,
ADD COLUMN     "serviceId" TEXT;

-- CreateTable
CREATE TABLE "CompanionGame" (
    "id" TEXT NOT NULL,
    "companionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "gameName" TEXT NOT NULL,
    "status" "CompanionGameStatus" NOT NULL,
    "approvedProfileVersion" DOUBLE PRECISION NOT NULL,
    "gameAccountId" TEXT,
    "rank" TEXT,
    "role" TEXT,
    "server" TEXT,
    "platform" TEXT,
    "style" TEXT,
    "introduction" TEXT NOT NULL,
    "coverImageKey" TEXT,
    "coverUrl" TEXT,
    "coverIntro" TEXT NOT NULL,
    "voiceGreeting" JSONB,
    "pendingApplicationId" TEXT,
    "pendingApplicationVersion" DOUBLE PRECISION,
    "latestRejectionReason" TEXT,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "updatedAt" DOUBLE PRECISION NOT NULL,
    "removedAt" DOUBLE PRECISION,

    CONSTRAINT "CompanionGame_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanionService" (
    "id" TEXT NOT NULL,
    "companionId" TEXT NOT NULL,
    "companionGameId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "unit" "CompanionServiceUnit" NOT NULL,
    "unitPrice" DECIMAL(30,12) NOT NULL,
    "listed" BOOLEAN NOT NULL,
    "legacyServiceId" TEXT,
    "deletedAt" DOUBLE PRECISION,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "updatedAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "CompanionService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GameServicePolicy" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "screenshotRequired" BOOLEAN NOT NULL,
    "maxServicesPerGame" DOUBLE PRECISION NOT NULL,
    "priceRanges" JSONB NOT NULL,
    "updatedAt" DOUBLE PRECISION NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "GameServicePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayerIdempotencyRecord" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "statusCode" DOUBLE PRECISION NOT NULL,
    "responseBody" JSONB,
    "createdAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "PlayerIdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CompanionGame_companionId_idx" ON "CompanionGame"("companionId");

-- CreateIndex
CREATE INDEX "CompanionGame_userId_idx" ON "CompanionGame"("userId");

-- CreateIndex
CREATE INDEX "CompanionService_companionId_idx" ON "CompanionService"("companionId");

-- CreateIndex
CREATE INDEX "CompanionService_companionGameId_idx" ON "CompanionService"("companionGameId");

-- CreateIndex
CREATE INDEX "CompanionService_userId_idx" ON "CompanionService"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "GameServicePolicy_gameId_key" ON "GameServicePolicy"("gameId");

-- CreateIndex
CREATE INDEX "PlayerIdempotencyRecord_userId_idx" ON "PlayerIdempotencyRecord"("userId");

-- AddForeignKey
ALTER TABLE "CompanionGame" ADD CONSTRAINT "CompanionGame_companionId_fkey" FOREIGN KEY ("companionId") REFERENCES "Companion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionGame" ADD CONSTRAINT "CompanionGame_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionService" ADD CONSTRAINT "CompanionService_companionId_fkey" FOREIGN KEY ("companionId") REFERENCES "Companion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionService" ADD CONSTRAINT "CompanionService_companionGameId_fkey" FOREIGN KEY ("companionGameId") REFERENCES "CompanionGame"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionService" ADD CONSTRAINT "CompanionService_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerIdempotencyRecord" ADD CONSTRAINT "PlayerIdempotencyRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
