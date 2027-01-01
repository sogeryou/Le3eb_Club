CREATE TYPE "FinanceReviewKind" AS ENUM ('ORDER','GIFT','VOUCHER','ADJUST');
CREATE TYPE "FinanceReviewStatus" AS ENUM ('PENDING','APPROVED','REJECTED','WITHDRAWN','VERIFY');
CREATE TABLE "FinanceReview" (
  "id" TEXT PRIMARY KEY, "submittedBy" TEXT NOT NULL, "createdAt" DOUBLE PRECISION NOT NULL,
  "signature" TEXT NOT NULL, "kind" "FinanceReviewKind" NOT NULL, "status" "FinanceReviewStatus" NOT NULL,
  "userId" TEXT NOT NULL, "recipientId" TEXT, "sourceId" TEXT, "reason" TEXT NOT NULL,
  "coinDelta" DECIMAL(30,12) NOT NULL, "diamondDelta" DECIMAL(30,12) NOT NULL,
  "returnedDiamonds" DECIMAL(30,12), "returnedCouponId" TEXT, "decidedBy" TEXT,
  "decidedAt" DOUBLE PRECISION, "decisionReason" TEXT, "holdReason" TEXT
);
