-- Content moderation results share the notification center with support tickets.
-- Additive only: existing ticket notification rows keep every value and need no backfill.

-- CreateEnum
CREATE TYPE "SystemNotificationTargetType" AS ENUM ('COMMUNITY_POST', 'COMMUNITY_COMMENT');

-- CreateEnum
CREATE TYPE "SystemNotificationReasonCode" AS ENUM ('SPAM', 'NSFW', 'HARASSMENT', 'SCAM', 'COPYRIGHT', 'OTHER');

-- AlterEnum
ALTER TYPE "SystemNotificationKind" ADD VALUE 'CONTENT_REMOVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'APPEAL_APPROVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'APPEAL_REJECTED';

-- AlterTable
ALTER TABLE "SystemNotification" ALTER COLUMN "ticketId" DROP NOT NULL,
ALTER COLUMN "ticketSubject" DROP NOT NULL,
ADD COLUMN     "targetType" "SystemNotificationTargetType",
ADD COLUMN     "targetId" TEXT,
ADD COLUMN     "postId" TEXT,
ADD COLUMN     "reasonCode" "SystemNotificationReasonCode";
