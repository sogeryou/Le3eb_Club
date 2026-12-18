-- CreateEnum
CREATE TYPE "AgencyRegion" AS ENUM ('ar', 'tr', 'en');

-- CreateEnum
CREATE TYPE "AgencyStatus" AS ENUM ('ACTIVE', 'DISSOLVED');

-- CreateEnum
CREATE TYPE "AgencyMembershipLeaveMethod" AS ENUM ('VOLUNTARY_APPROVED', 'VOLUNTARY_PLATFORM_RULING', 'OWNER_REMOVED', 'AGENCY_DISSOLVED');

-- CreateEnum
CREATE TYPE "AgencyApplicationRegion" AS ENUM ('ar', 'tr', 'en');

-- CreateEnum
CREATE TYPE "AgencyApplicationType" AS ENUM ('CREATE_AGENCY', 'JOIN_AGENCY');

-- CreateEnum
CREATE TYPE "AgencyApplicationStatus" AS ENUM ('APPROVED', 'REJECTED', 'EXPIRED', 'PENDING_REVIEW', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "AgencyInvitationStatus" AS ENUM ('PENDING', 'EXPIRED', 'ACCEPTED', 'DECLINED', 'REVOKED', 'INVALID');

-- AlterEnum
ALTER TYPE "AuditLogTargetType" ADD VALUE 'agency';

-- CreateTable
CREATE TABLE "Agency" (
    "id" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "region" "AgencyRegion" NOT NULL,
    "status" "AgencyStatus" NOT NULL,
    "pendingCover" JSONB,
    "profile" JSONB NOT NULL,
    "createdAt" DOUBLE PRECISION NOT NULL,
    "version" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "Agency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyMembership" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" DOUBLE PRECISION NOT NULL,
    "leftAt" DOUBLE PRECISION,
    "leaveMethod" "AgencyMembershipLeaveMethod",
    "cooldownUntil" DOUBLE PRECISION,

    CONSTRAINT "AgencyMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyApplication" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "region" "AgencyApplicationRegion" NOT NULL,
    "type" "AgencyApplicationType" NOT NULL,
    "agencyId" TEXT,
    "profile" JSONB,
    "version" DOUBLE PRECISION NOT NULL,
    "status" "AgencyApplicationStatus" NOT NULL,
    "submittedAt" DOUBLE PRECISION NOT NULL,
    "expiresAt" DOUBLE PRECISION,
    "decision" JSONB,
    "reviewerId" TEXT,
    "history" JSONB,

    CONSTRAINT "AgencyApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyInvitation" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "sentAt" DOUBLE PRECISION NOT NULL,
    "expiresAt" DOUBLE PRECISION NOT NULL,
    "version" DOUBLE PRECISION NOT NULL,
    "status" "AgencyInvitationStatus" NOT NULL,
    "respondedAt" DOUBLE PRECISION,

    CONSTRAINT "AgencyInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyWrite" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "statusCode" DOUBLE PRECISION NOT NULL,
    "responseBody" JSONB,
    "createdAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "AgencyWrite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Agency_publicId_key" ON "Agency"("publicId");

-- CreateIndex
CREATE INDEX "Agency_ownerId_idx" ON "Agency"("ownerId");

-- CreateIndex
CREATE INDEX "AgencyMembership_agencyId_idx" ON "AgencyMembership"("agencyId");

-- CreateIndex
CREATE INDEX "AgencyMembership_userId_idx" ON "AgencyMembership"("userId");

-- CreateIndex
CREATE INDEX "AgencyApplication_userId_idx" ON "AgencyApplication"("userId");

-- CreateIndex
CREATE INDEX "AgencyApplication_agencyId_idx" ON "AgencyApplication"("agencyId");

-- CreateIndex
CREATE INDEX "AgencyInvitation_userId_idx" ON "AgencyInvitation"("userId");

-- CreateIndex
CREATE INDEX "AgencyInvitation_agencyId_idx" ON "AgencyInvitation"("agencyId");

-- CreateIndex
CREATE INDEX "AgencyWrite_userId_idx" ON "AgencyWrite"("userId");

-- AddForeignKey
ALTER TABLE "Agency" ADD CONSTRAINT "Agency_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyMembership" ADD CONSTRAINT "AgencyMembership_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyMembership" ADD CONSTRAINT "AgencyMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyApplication" ADD CONSTRAINT "AgencyApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyApplication" ADD CONSTRAINT "AgencyApplication_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyInvitation" ADD CONSTRAINT "AgencyInvitation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyInvitation" ADD CONSTRAINT "AgencyInvitation_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyWrite" ADD CONSTRAINT "AgencyWrite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preserve historical joins while enforcing one current membership across all agencies.
CREATE UNIQUE INDEX "AgencyMembership_active_user" ON "AgencyMembership" ("userId") WHERE "leftAt" IS NULL;
ALTER TABLE "Agency" ADD CONSTRAINT "Agency_publicId_digits" CHECK ("publicId" ~ '^[0-9]{6}$');
