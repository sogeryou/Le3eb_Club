-- Additive only. Existing rows and permission arrays are unchanged.
ALTER TYPE "UserAdminRoleTemplate" ADD VALUE IF NOT EXISTS 'SUPPORT_ADMIN';
