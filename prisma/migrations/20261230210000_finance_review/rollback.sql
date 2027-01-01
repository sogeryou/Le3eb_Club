BEGIN;
LOCK TABLE "FinanceReview" IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "FinanceReview") THEN
    RAISE EXCEPTION 'Keep finance review history';
  END IF;
END $$;
DROP TABLE "FinanceReview";
DROP TYPE "FinanceReviewKind", "FinanceReviewStatus";
COMMIT;
