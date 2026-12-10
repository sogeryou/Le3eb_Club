-- CreateEnum
CREATE TYPE "RelationshipType" AS ENUM ('FOLLOW', 'BLOCK');

-- CreateEnum
CREATE TYPE "SocialNotificationKind" AS ENUM ('FOLLOW', 'POST_LIKE', 'COMMENT', 'REPLY', 'COMMENT_LIKE');

-- CreateEnum
CREATE TYPE "WalletTransactionBalanceSource" AS ENUM ('frozen');

-- CreateEnum
CREATE TYPE "OrderStartTimedOutFor" AS ENUM ('companion', 'buyer', 'both');

-- CreateEnum
CREATE TYPE "OrderFundingStatus" AS ENUM ('HELD', 'SPENT', 'RELEASED');

-- CreateEnum
CREATE TYPE "OrderCancellationReason" AS ENUM ('REJECTED', 'CANCELLED', 'ACCEPT_TIMEOUT', 'START_TIMEOUT', 'COMPANION_STOPPED', 'ADMIN_CANCELLED');

-- CreateEnum
CREATE TYPE "CompanionExposureLogSurface" AS ENUM ('home');

-- CreateEnum
CREATE TYPE "CompanionExposureLogAction" AS ENUM ('profile', 'book');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "WalletTransactionType" ADD VALUE 'ORDER_HOLD';
ALTER TYPE "WalletTransactionType" ADD VALUE 'ORDER_RELEASE';

-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE 'AWAITING_COMPLETION';

-- AlterEnum
ALTER TYPE "AuditLogTargetType" ADD VALUE 'banner';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ModerationReportTargetType" ADD VALUE 'COMMUNITY_POST';
ALTER TYPE "ModerationReportTargetType" ADD VALUE 'COMMUNITY_COMMENT';

-- AlterTable
ALTER TABLE "Wallet" ADD COLUMN     "frozenCoins" DECIMAL(30,12);

-- AlterTable
ALTER TABLE "WalletTransaction" ADD COLUMN     "balanceSource" "WalletTransactionBalanceSource";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "playlinks" JSONB,
ADD COLUMN     "profileBio" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "acceptBy" DOUBLE PRECISION,
ADD COLUMN     "buyerStartConfirmedAt" DOUBLE PRECISION,
ADD COLUMN     "cancellationReason" "OrderCancellationReason",
ADD COLUMN     "companionStartConfirmedAt" DOUBLE PRECISION,
ADD COLUMN     "completionProof" JSONB,
ADD COLUMN     "createRequestId" TEXT,
ADD COLUMN     "createRequestSignature" TEXT,
ADD COLUMN     "disputeAttachments" JSONB,
ADD COLUMN     "fundingStatus" "OrderFundingStatus",
ADD COLUMN     "gameName" TEXT,
ADD COLUMN     "serviceDisputedAt" DOUBLE PRECISION,
ADD COLUMN     "serviceUnit" TEXT,
ADD COLUMN     "startBy" DOUBLE PRECISION,
ADD COLUMN     "startException" JSONB,
ADD COLUMN     "startTimedOutFor" "OrderStartTimedOutFor";

-- AlterTable
ALTER TABLE "CompanionExposureLog" ADD COLUMN     "action" "CompanionExposureLogAction",
ADD COLUMN     "position" DOUBLE PRECISION,
ADD COLUMN     "surface" "CompanionExposureLogSurface";

-- CreateTable
CREATE TABLE "CommunityPost" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "gameId" TEXT,
    "timestamp" DOUBLE PRECISION NOT NULL,
    "editedAt" DOUBLE PRECISION,
    "deletedAt" DOUBLE PRECISION,
    "imageMimes" JSONB NOT NULL,
    "likedBy" JSONB NOT NULL,
    "comments" JSONB NOT NULL,

    CONSTRAINT "CommunityPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Relationship" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "RelationshipType" NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "Relationship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialNotification" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "kind" "SocialNotificationKind" NOT NULL,
    "timestamp" DOUBLE PRECISION NOT NULL,
    "readAt" DOUBLE PRECISION,
    "postId" TEXT,
    "commentId" TEXT,

    CONSTRAINT "SocialNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HomeBanner" (
    "id" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL,
    "revision" DOUBLE PRECISION NOT NULL,
    "title" TEXT NOT NULL,
    "order" DOUBLE PRECISION NOT NULL,
    "target" JSONB NOT NULL,
    "startsAt" DOUBLE PRECISION,
    "endsAt" DOUBLE PRECISION,
    "imageKey" TEXT NOT NULL,
    "mime" TEXT NOT NULL,

    CONSTRAINT "HomeBanner_pkey" PRIMARY KEY ("id")
);

