BEGIN;
LOCK TABLE "AgencyOrderAttribution" IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
  IF EXISTS (SELECT FROM "AgencyOrderAttribution") THEN
    RAISE EXCEPTION 'Keep recorded order attribution';
  END IF;
END $$;
DROP TABLE "AgencyOrderAttribution";
COMMIT;
