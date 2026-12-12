-- CreateEnum
CREATE TYPE "SystemNotificationKind" AS ENUM ('TICKET_REPLY', 'TICKET_RESOLVED');

-- AlterEnum
ALTER TYPE "AuditLogTargetType" ADD VALUE 'ticket';

-- AlterTable
ALTER TABLE "SupportTicket" ADD COLUMN     "attachments" JSONB,
ADD COLUMN     "updatedAt" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "SystemNotification" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "kind" "SystemNotificationKind" NOT NULL,
    "ticketId" TEXT NOT NULL,
    "ticketSubject" TEXT NOT NULL,
    "preview" TEXT,
    "timestamp" DOUBLE PRECISION NOT NULL,
    "readAt" DOUBLE PRECISION,

    CONSTRAINT "SystemNotification_pkey" PRIMARY KEY ("id")
);
