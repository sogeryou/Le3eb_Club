-- CreateEnum
CREATE TYPE "RechargeOrderPaymentMethod" AS ENUM ('GOOGLE_PAY', 'APPLE_PAY');

-- CreateEnum
CREATE TYPE "RechargeOrderStatus" AS ENUM ('PENDING', 'PAID', 'SUCCESS', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "WalletTransactionType" AS ENUM ('RECHARGE', 'ORDER_PAY', 'REFUND', 'ADMIN_ADJUST', 'EXCHANGE', 'WITHDRAW', 'INCOME', 'GIFT_PAY');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'PLAYER', 'ADMIN');

-- CreateEnum
CREATE TYPE "UserAdminRoleTemplate" AS ENUM ('SUPER_ADMIN', 'FINANCE_ADMIN', 'RISK_ADMIN', 'CONTENT_ADMIN');

-- CreateEnum
CREATE TYPE "UserGender" AS ENUM ('M', 'F', 'U');

-- CreateEnum
CREATE TYPE "UserAccountStatus" AS ENUM ('ACTIVE', 'FROZEN', 'RISK_HOLD');

-- CreateEnum
CREATE TYPE "CompanionStatus" AS ENUM ('PENDING', 'PENDING_REVIEW', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CompanionAvailability" AS ENUM ('ONLINE', 'OFFLINE', 'BUSY');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('CREATED', 'ACCEPTED', 'IN_SERVICE', 'COMPLETED', 'CANCELLED', 'DISPUTED');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RiskEventType" AS ENUM ('HIGH_FREQUENCY_RECHARGE', 'ORDER_DISPUTE', 'NEGATIVE_BALANCE');

-- CreateEnum
CREATE TYPE "RiskEventSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "RiskEventStatus" AS ENUM ('OPEN', 'RESOLVED');

-- CreateEnum
CREATE TYPE "AuditLogTargetType" AS ENUM ('companion', 'order', 'review', 'risk', 'finance', 'recharge', 'user', 'withdrawal', 'report');

-- CreateEnum
CREATE TYPE "WithdrawalRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ModerationReportTargetType" AS ENUM ('USER', 'ORDER', 'COMPANION');

-- CreateEnum
CREATE TYPE "ModerationReportStatus" AS ENUM ('PENDING', 'RESOLVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "CouponTemplateType" AS ENUM ('FIXED', 'PERCENT');

-- CreateEnum
CREATE TYPE "CouponTemplateScope" AS ENUM ('COMPANION', 'ALL', 'GAME');

-- CreateEnum
CREATE TYPE "CouponGrantStatus" AS ENUM ('ACTIVE', 'USED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "CompanionExposureLogEventType" AS ENUM ('impression', 'click', 'detail');

-- CreateEnum
CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'RESOLVED', 'ASSIGNED');

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "participants" JSONB NOT NULL,
    "messages" JSONB NOT NULL,
    "readThrough" JSONB NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RechargeOrder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "amount" DECIMAL(30,12) NOT NULL,
    "coins" DECIMAL(30,12) NOT NULL,
    "paymentMethod" "RechargeOrderPaymentMethod" NOT NULL,
    "status" "RechargeOrderStatus" NOT NULL,
    "transactionId" TEXT,
    "timestamp" DOUBLE PRECISION NOT NULL,
    "riskFlag" BOOLEAN,
    "riskReason" TEXT,
    "grossCoins" DECIMAL(30,12),
    "channelFeeUsd" DECIMAL(30,12),
    "moneyPolicy" JSONB,
    "sandboxOnly" BOOLEAN,

    CONSTRAINT "RechargeOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Wallet" (
    "userId" TEXT NOT NULL,
    "balance" DECIMAL(30,12) NOT NULL,
    "lastUpdated" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "WalletTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "type" "WalletTransactionType" NOT NULL,
    "amount" DECIMAL(30,12) NOT NULL,
    "balanceAfter" DECIMAL(30,12),
    "referenceId" TEXT,
    "timestamp" DOUBLE PRECISION NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "WalletTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiamondWallet" (
    "userId" TEXT NOT NULL,
    "balance" DECIMAL(30,12) NOT NULL,
    "lastUpdated" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "DiamondWallet_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "DailyRechargeLimit" (
    "userId" TEXT NOT NULL,
    "amount" DECIMAL(30,12) NOT NULL,
    "lastReset" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "DailyRechargeLimit_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "password" TEXT,
    "role" "UserRole" NOT NULL,
    "adminRoleTemplate" "UserAdminRoleTemplate",
    "permissions" JSONB,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "gender" "UserGender",
    "phone" TEXT,
    "country" TEXT,
    "birthDate" TEXT,
    "googleSubject" TEXT,
    "emailVerifiedAt" DOUBLE PRECISION,
    "lastLoginAt" DOUBLE PRECISION,
    "accountStatus" "UserAccountStatus",
    "followCount" DOUBLE PRECISION,
    "deviceId" TEXT,
    "deviceModel" TEXT,
    "banModules" JSONB,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "token" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("token")
);

-- CreateTable
CREATE TABLE "Companion" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gameName" TEXT NOT NULL,
    "intro" TEXT NOT NULL,
    "hourlyRate" DECIMAL(30,12) NOT NULL,
    "status" "CompanionStatus" NOT NULL,
    "rejectionReason" TEXT,
    "availability" "CompanionAvailability" NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "updatedAt" DOUBLE PRECISION NOT NULL,
    "services" JSONB,

    CONSTRAINT "Companion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companionId" TEXT NOT NULL,
    "serviceName" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unitPrice" DECIMAL(30,12) NOT NULL,
    "totalPrice" DECIMAL(30,12) NOT NULL,
    "moneyPolicy" JSONB,
    "settlementDiamonds" DECIMAL(30,12),
    "status" "OrderStatus" NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "acceptedAt" DOUBLE PRECISION,
    "startedAt" DOUBLE PRECISION,
    "completedAt" DOUBLE PRECISION,
    "cancelledAt" DOUBLE PRECISION,
    "disputeReason" TEXT,
    "settlementDone" BOOLEAN,
    "updatedAt" DOUBLE PRECISION,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companionId" TEXT NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL,
    "content" TEXT NOT NULL,
    "status" "ReviewStatus" NOT NULL,
    "moderationReason" TEXT,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "updatedAt" DOUBLE PRECISION,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RiskEvent" (
    "id" TEXT NOT NULL,
    "type" "RiskEventType" NOT NULL,
    "relatedEntityId" TEXT NOT NULL,
    "severity" "RiskEventSeverity" NOT NULL,
    "status" "RiskEventStatus" NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "resolvedAt" DOUBLE PRECISION,
    "resolvedBy" TEXT,

    CONSTRAINT "RiskEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" "AuditLogTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "metadata" JSONB,
    "timestamp" DOUBLE PRECISION NOT NULL,
    "prevHash" TEXT NOT NULL,
    "hash" TEXT NOT NULL,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WithdrawalRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "diamondAmount" DECIMAL(30,12) NOT NULL,
    "feeUsd" DECIMAL(30,12) NOT NULL,
    "payoutUsd" DECIMAL(30,12) NOT NULL,
    "channel" TEXT NOT NULL,
    "status" "WithdrawalRequestStatus" NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "reviewedAt" DOUBLE PRECISION,
    "reviewedBy" TEXT,
    "adminNote" TEXT,
    "orderRef" TEXT,

    CONSTRAINT "WithdrawalRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModerationReport" (
    "id" TEXT NOT NULL,
    "reporterUserId" TEXT NOT NULL,
    "targetType" "ModerationReportTargetType" NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ModerationReportStatus" NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "resolutionNote" TEXT,

    CONSTRAINT "ModerationReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CouponTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "CouponTemplateType" NOT NULL,
    "value" DECIMAL(30,12) NOT NULL,
    "minSpend" DECIMAL(30,12) NOT NULL,
    "validityDays" DOUBLE PRECISION NOT NULL,
    "maxIssue" DOUBLE PRECISION NOT NULL,
    "scope" "CouponTemplateScope" NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "CouponTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CouponGrant" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "CouponGrantStatus" NOT NULL,
    "issuedAt" DOUBLE PRECISION NOT NULL,
    "expiresAt" DOUBLE PRECISION NOT NULL,
    "usedAt" DOUBLE PRECISION,
    "orderId" TEXT,

    CONSTRAINT "CouponGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceBan" (
    "deviceId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "DeviceBan_pkey" PRIMARY KEY ("deviceId")
);

-- CreateTable
CREATE TABLE "CompanionExposureLog" (
    "id" TEXT NOT NULL,
    "companionId" TEXT NOT NULL,
    "viewerId" TEXT,
    "eventType" "CompanionExposureLogEventType" NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "CompanionExposureLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportTicket" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "SupportTicketStatus" NOT NULL,
    "assignee" TEXT,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "resolvedAt" DOUBLE PRECISION,
    "responses" JSONB NOT NULL,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentIdempotency" (
    "transactionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "resultJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentIdempotency_pkey" PRIMARY KEY ("transactionId")
);

-- CreateTable
CREATE TABLE "SettlementJob" (
    "id" TEXT NOT NULL,
    "weekKey" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SettlementJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RechargeOrder_userId_idx" ON "RechargeOrder"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_googleSubject_key" ON "User"("googleSubject");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Companion_userId_idx" ON "Companion"("userId");

-- CreateIndex
CREATE INDEX "Order_userId_idx" ON "Order"("userId");

-- CreateIndex
CREATE INDEX "Order_companionId_idx" ON "Order"("companionId");

-- CreateIndex
CREATE UNIQUE INDEX "Review_orderId_key" ON "Review"("orderId");

-- CreateIndex
CREATE INDEX "Review_userId_idx" ON "Review"("userId");

-- CreateIndex
CREATE INDEX "Review_companionId_idx" ON "Review"("companionId");

-- CreateIndex
CREATE INDEX "WithdrawalRequest_userId_idx" ON "WithdrawalRequest"("userId");

-- CreateIndex
CREATE INDEX "ModerationReport_reporterUserId_idx" ON "ModerationReport"("reporterUserId");

-- CreateIndex
CREATE INDEX "CouponGrant_templateId_idx" ON "CouponGrant"("templateId");

-- CreateIndex
CREATE INDEX "CouponGrant_userId_idx" ON "CouponGrant"("userId");

-- CreateIndex
CREATE INDEX "CouponGrant_orderId_idx" ON "CouponGrant"("orderId");

-- CreateIndex
CREATE INDEX "SupportTicket_userId_idx" ON "SupportTicket"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "SettlementJob_weekKey_key" ON "SettlementJob"("weekKey");

-- AddForeignKey
ALTER TABLE "RechargeOrder" ADD CONSTRAINT "RechargeOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiamondWallet" ADD CONSTRAINT "DiamondWallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyRechargeLimit" ADD CONSTRAINT "DailyRechargeLimit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Companion" ADD CONSTRAINT "Companion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_companionId_fkey" FOREIGN KEY ("companionId") REFERENCES "Companion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_companionId_fkey" FOREIGN KEY ("companionId") REFERENCES "Companion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WithdrawalRequest" ADD CONSTRAINT "WithdrawalRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModerationReport" ADD CONSTRAINT "ModerationReport_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponGrant" ADD CONSTRAINT "CouponGrant_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "CouponTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponGrant" ADD CONSTRAINT "CouponGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponGrant" ADD CONSTRAINT "CouponGrant_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
