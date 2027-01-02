CREATE TABLE "AgencyOrderAttribution" (
  "id" TEXT PRIMARY KEY,
  "incomeEntryId" TEXT NOT NULL,
  "recipientId" TEXT NOT NULL,
  "settledAt" DOUBLE PRECISION NOT NULL,
  "diamonds" DECIMAL(30,12) NOT NULL,
  "agencyId" TEXT,
  "membershipId" TEXT,
  "ownerId" TEXT,
  "ownerOrder" BOOLEAN NOT NULL
);
