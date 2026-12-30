-- First revert assignments from the pre-change role/grant inventory in both stores.
-- Run during a maintenance window before starting older binaries.
BEGIN;
LOCK TABLE "User" IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "User" WHERE "adminRoleTemplate"::text = 'SUPPORT_ADMIN'
             OR "permissions"::jsonb ? 'TICKET_MANAGE') THEN
    RAISE EXCEPTION 'Restore role assignments and permission arrays before rollback';
  END IF;
END $$;
ALTER TYPE "UserAdminRoleTemplate" RENAME TO "UserAdminRoleTemplateWithSupport";
CREATE TYPE "UserAdminRoleTemplate" AS ENUM ('SUPER_ADMIN', 'FINANCE_ADMIN', 'RISK_ADMIN', 'CONTENT_ADMIN');
ALTER TABLE "User" ALTER COLUMN "adminRoleTemplate" TYPE "UserAdminRoleTemplate"
  USING "adminRoleTemplate"::text::"UserAdminRoleTemplate";
DROP TYPE "UserAdminRoleTemplateWithSupport";
COMMIT;
