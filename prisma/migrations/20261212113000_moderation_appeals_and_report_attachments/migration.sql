-- CreateEnum
CREATE TYPE "ModerationReportActionTaken" AS ENUM ('NONE', 'TAKEDOWN', 'RESTORE');

-- CreateEnum
CREATE TYPE "ModerationAppealTargetType" AS ENUM ('COMMUNITY_POST', 'COMMUNITY_COMMENT');

-- CreateEnum
CREATE TYPE "ModerationAppealStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditLogTargetType" ADD VALUE 'community_post';
ALTER TYPE "AuditLogTargetType" ADD VALUE 'community_comment';
ALTER TYPE "AuditLogTargetType" ADD VALUE 'appeal';

-- AlterTable
ALTER TABLE "CommunityPost" ADD COLUMN     "moderation" JSONB;

-- AlterTable
ALTER TABLE "ModerationReport" ADD COLUMN     "actionTaken" "ModerationReportActionTaken",
ADD COLUMN     "attachments" JSONB,
ADD COLUMN     "resolvedAt" DOUBLE PRECISION,
ADD COLUMN     "resolvedBy" TEXT,
ADD COLUMN     "targetPostId" TEXT;

-- CreateTable
CREATE TABLE "ModerationAppeal" (
    "id" TEXT NOT NULL,
    "targetType" "ModerationAppealTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ModerationAppealStatus" NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "reviewedAt" DOUBLE PRECISION,
    "reviewedBy" TEXT,
    "reviewNote" TEXT,
    "takedownAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "ModerationAppeal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ModerationAppeal_authorUserId_idx" ON "ModerationAppeal"("authorUserId");

-- AddForeignKey
ALTER TABLE "ModerationAppeal" ADD CONSTRAINT "ModerationAppeal_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
