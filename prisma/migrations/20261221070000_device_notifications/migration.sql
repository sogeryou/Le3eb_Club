-- CreateEnum
CREATE TYPE "PushDeviceProvider" AS ENUM ('fcm', 'apns');

-- CreateEnum
CREATE TYPE "SystemNotificationOrderEvent" AS ENUM ('CREATED', 'ACCEPTED', 'BUYER_READY', 'COMPANION_READY', 'IN_SERVICE', 'AWAITING_COMPLETION', 'COMPLETED', 'CANCELLED', 'DISPUTED');

-- AlterEnum
ALTER TYPE "SystemNotificationKind" ADD VALUE 'ORDER_CHANGED';

-- AlterTable
ALTER TABLE "SystemNotification" ADD COLUMN     "orderEvent" "SystemNotificationOrderEvent",
ADD COLUMN     "orderId" TEXT;

-- CreateTable
CREATE TABLE "PushDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" "PushDeviceProvider" NOT NULL,
    "installationHash" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "epoch" DOUBLE PRECISION NOT NULL,
    "authVersion" DOUBLE PRECISION NOT NULL,
    "expiresAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "PushDevice_pkey" PRIMARY KEY ("id")
);
