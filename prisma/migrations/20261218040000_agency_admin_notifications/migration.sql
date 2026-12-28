-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_CREATE_APPROVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_CREATE_REJECTED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_JOIN_REQUEST_RECEIVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_JOIN_APPROVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_JOIN_REJECTED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_INVITATION_RECEIVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_INVITATION_ACCEPTED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_INVITATION_DECLINED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_MEMBER_REMOVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_LEAVE_REQUEST_RECEIVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_LEAVE_OWNER_APPROVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_LEAVE_OWNER_REJECTED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_LEAVE_ESCALATED_TIMEOUT';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_LEAVE_ESCALATED_APPEAL';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_LEAVE_PLATFORM_APPROVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_LEAVE_PLATFORM_REJECTED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_PROFILE_CHANGE_APPROVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_PROFILE_CHANGE_REJECTED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_OWNER_TRANSFERRED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_DISSOLVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'AGENCY_COMMISSION_PAID';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'PLAYER_APPLICATION_SUBMITTED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'PLAYER_APPLICATION_APPROVED';
ALTER TYPE "SystemNotificationKind" ADD VALUE 'PLAYER_APPLICATION_REJECTED';

-- AlterTable
ALTER TABLE "SystemNotification" ADD COLUMN     "agency" JSONB,
ADD COLUMN     "playerApplication" JSONB;

-- AlterTable
ALTER TABLE "AgencyInvitation" ADD COLUMN     "closureReason" TEXT;
