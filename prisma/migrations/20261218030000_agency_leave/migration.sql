-- AlterTable
ALTER TABLE "AgencyMembership" ADD COLUMN     "leaveRequests" JSONB;

-- CreateTable
CREATE TABLE "AgencyCooldown" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "leaveCooldownDays" DOUBLE PRECISION NOT NULL,
    "reason" TEXT NOT NULL,
    "updatedAt" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "AgencyCooldown_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgencyCooldown_userId_idx" ON "AgencyCooldown"("userId");

-- AddForeignKey
ALTER TABLE "AgencyCooldown" ADD CONSTRAINT "AgencyCooldown_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
