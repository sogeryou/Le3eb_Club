-- CreateEnum
CREATE TYPE "PlayerApplicationStatus" AS ENUM ('APPROVED', 'REJECTED', 'PENDING_REVIEW', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "PlayerApplicationRegion" AS ENUM ('ar', 'tr', 'en');

-- CreateTable
CREATE TABLE "PlayerApplication" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "version" DOUBLE PRECISION NOT NULL,
    "status" "PlayerApplicationStatus" NOT NULL,
    "gameName" TEXT NOT NULL,
    "region" "PlayerApplicationRegion" NOT NULL,
    "submittedAt" DOUBLE PRECISION NOT NULL,
    "membershipId" TEXT,
    "agencyId" TEXT,
    "form" JSONB NOT NULL,
    "decision" JSONB,
    "reviewerId" TEXT,
    "draftId" TEXT,

    CONSTRAINT "PlayerApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlayerDraft" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "version" DOUBLE PRECISION NOT NULL,
    "savedAt" DOUBLE PRECISION NOT NULL,
    "form" JSONB NOT NULL,

    CONSTRAINT "PlayerDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlayerApplication_userId_idx" ON "PlayerApplication"("userId");

-- CreateIndex
CREATE INDEX "PlayerDraft_userId_idx" ON "PlayerDraft"("userId");

-- AddForeignKey
ALTER TABLE "PlayerApplication" ADD CONSTRAINT "PlayerApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlayerDraft" ADD CONSTRAINT "PlayerDraft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
