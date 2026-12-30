import type { AdminRoleTemplate } from '../backend/domain/types.js';

export const businessRoles = [
  'FINANCE_ADMIN', 'RISK_ADMIN', 'CONTENT_ADMIN', 'SUPPORT_ADMIN',
] as const satisfies readonly Exclude<AdminRoleTemplate, 'SUPER_ADMIN'>[];

export type BusinessRole = typeof businessRoles[number];
export type AdminCandidate = { id: string; username: string; email: string };
