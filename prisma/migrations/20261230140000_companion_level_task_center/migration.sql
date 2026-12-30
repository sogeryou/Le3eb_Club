-- CreateEnum
CREATE TYPE "CompanionSettlementRunStatus" AS ENUM ('COMPLETED', 'FAILED', 'IN_PROGRESS');

-- CreateTable
CREATE TABLE "CompanionLevel" (
    "id" TEXT NOT NULL,
    "companionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "level" DOUBLE PRECISION NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "justLeveledUpThisWeek" BOOLEAN NOT NULL,
    "weeksWithoutOrder" DOUBLE PRECISION NOT NULL,
    "consecutiveL1Weeks" DOUBLE PRECISION NOT NULL,
    "lastSettledWeekKey" TEXT,
    "lastSettledAt" DOUBLE PRECISION,
    "latestBreakdown" JSONB,
    "latestWeeklyStats" JSONB,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "updatedAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "CompanionLevel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanionLevelSettlement" (
    "id" TEXT NOT NULL,
    "weekKey" TEXT NOT NULL,
    "weekStartAt" DOUBLE PRECISION NOT NULL,
    "weekEndAt" DOUBLE PRECISION NOT NULL,
    "companionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "previousLevel" DOUBLE PRECISION NOT NULL,
    "previousScore" DOUBLE PRECISION NOT NULL,
    "newLevel" DOUBLE PRECISION NOT NULL,
    "newScore" DOUBLE PRECISION NOT NULL,
    "leveledUp" BOOLEAN NOT NULL,
    "previousWeeksWithoutOrder" DOUBLE PRECISION NOT NULL,
    "newWeeksWithoutOrder" DOUBLE PRECISION NOT NULL,
    "breakdown" JSONB NOT NULL,
    "stats" JSONB NOT NULL,
    "settledAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "CompanionLevelSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanionLoginDay" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "firstSeenAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "CompanionLoginDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanionSettlementRun" (
    "id" TEXT NOT NULL,
    "weekKey" TEXT NOT NULL,
    "weekStartAt" DOUBLE PRECISION NOT NULL,
    "weekEndAt" DOUBLE PRECISION NOT NULL,
    "status" "CompanionSettlementRunStatus" NOT NULL,
    "startedAt" DOUBLE PRECISION NOT NULL,
    "completedAt" DOUBLE PRECISION,
    "processedCount" DOUBLE PRECISION NOT NULL,
    "skippedCount" DOUBLE PRECISION NOT NULL,
    "totalCompanions" DOUBLE PRECISION NOT NULL,
    "lastError" TEXT,

    CONSTRAINT "CompanionSettlementRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanionLevelConfig" (
    "id" TEXT NOT NULL,
    "launchedAt" DOUBLE PRECISION NOT NULL,
    "exposureMultipliers" JSONB,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "updatedAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "CompanionLevelConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CompanionLevel_companionId_idx" ON "CompanionLevel"("companionId");

-- CreateIndex
CREATE INDEX "CompanionLevel_userId_idx" ON "CompanionLevel"("userId");

-- CreateIndex
CREATE INDEX "CompanionLevelSettlement_companionId_idx" ON "CompanionLevelSettlement"("companionId");

-- CreateIndex
CREATE INDEX "CompanionLevelSettlement_userId_idx" ON "CompanionLevelSettlement"("userId");

-- CreateIndex
CREATE INDEX "CompanionLoginDay_userId_idx" ON "CompanionLoginDay"("userId");

-- AddForeignKey
ALTER TABLE "CompanionLevel" ADD CONSTRAINT "CompanionLevel_companionId_fkey" FOREIGN KEY ("companionId") REFERENCES "Companion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionLevel" ADD CONSTRAINT "CompanionLevel_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionLevelSettlement" ADD CONSTRAINT "CompanionLevelSettlement_companionId_fkey" FOREIGN KEY ("companionId") REFERENCES "Companion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionLevelSettlement" ADD CONSTRAINT "CompanionLevelSettlement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanionLoginDay" ADD CONSTRAINT "CompanionLoginDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
