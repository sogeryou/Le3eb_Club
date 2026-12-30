import type { AdminPermission, AdminRoleTemplate } from '../backend/domain/types';

export type NavId =
  | 'dashboard'
  | 'users'
  | 'withdrawals'
  | 'diamondPolicy'
  | 'reports'
  | 'tickets'
  | 'data'
  | 'companions'
  | 'playerApplications'
  | 'orders'
  | 'banners'
  | 'reviews'
  | 'risks'
  | 'refunds'
  | 'finance'
  | 'agencies'
  | 'audit';

/**
 * What a signed-in admin needs before a page or form is drawn. The permission and role names are
 * the server's own types, so a name the server does not have fails to compile here. This decides
 * what is shown only; the server checks every request itself.
 *
 * 'STAFF' is any admin role except support, whose console is the ticket page alone.
 */
type Need = null | 'SUPER_ADMIN' | 'STAFF' | AdminPermission | readonly AdminPermission[];

/** One entry per page; a list means any one of them is enough. */
export const NAV_ACCESS: Record<NavId, Need> = {
  dashboard: 'STAFF',
  users: 'STAFF',
  audit: 'STAFF',
  tickets: 'TICKET_MANAGE',
  data: ['FINANCE_RECON', 'RISK_REVIEW'],
  withdrawals: 'FINANCE_RECON',
  finance: 'FINANCE_RECON',
  refunds: ['FINANCE_RECON', 'RECHARGE_MANUAL'],
  reports: 'REVIEW_MODERATE',
  reviews: 'REVIEW_MODERATE',
  companions: 'COMPANION_REVIEW',
  playerApplications: 'COMPANION_REVIEW',
  orders: 'ORDER_OPERATE',
  banners: 'BANNER_MANAGE',
  risks: 'RISK_REVIEW',
  diamondPolicy: 'SUPER_ADMIN',
  agencies: 'SUPER_ADMIN',
};

/** The tabs inside Data Reports. */
export const DATA_TAB_ACCESS = {
  overview: 'FINANCE_RECON',
  recharges: 'FINANCE_RECON',
  orders: 'FINANCE_RECON',
  withdrawals: 'FINANCE_RECON',
  companions: 'FINANCE_RECON',
  recharge_risk: 'RISK_REVIEW',
} as const satisfies Record<string, Need>;

/** Exporting the audit log, and giving another admin a role. */
export const AUDIT_EXPORT_ACCESS: Need = 'SUPER_ADMIN';
export const ROLE_ASSIGN_ACCESS: Need = 'SUPER_ADMIN';

/** The four forms in a user's detail panel. */
export const USER_FORM_ACCESS = {
  walletAdjust: 'RECHARGE_MANUAL',
  voucher: 'RECHARGE_MANUAL',
  accountStatus: 'RISK_REVIEW',
  profile: 'RISK_REVIEW',
} as const satisfies Record<string, AdminPermission>;

export type AdminAccess = { permissions: readonly string[]; roleTemplate?: string | null };

const SUPER_ADMIN: AdminRoleTemplate = 'SUPER_ADMIN';
const SUPPORT_ADMIN: AdminRoleTemplate = 'SUPPORT_ADMIN';
/** Roles that are sent trimmed records: a nickname and an ID for a user, and no private fields elsewhere. */
const TRIMMED_RECORD_ROLES: readonly AdminRoleTemplate[] = ['CONTENT_ADMIN'];
/** A super admin works tickets whether or not the grant was stored on the account. */
const SUPER_ADMIN_ALWAYS: readonly AdminPermission[] = ['TICKET_MANAGE'];

export function allows(access: AdminAccess, need: Need): boolean {
  if (need === null) return true;
  if (need === 'SUPER_ADMIN') return access.roleTemplate === SUPER_ADMIN;
  if (need === 'STAFF') return Boolean(access.roleTemplate) && access.roleTemplate !== SUPPORT_ADMIN;
  return (typeof need === 'string' ? [need] : need).some(permission =>
    access.permissions.includes(permission) || (access.roleTemplate === SUPER_ADMIN && SUPER_ADMIN_ALWAYS.includes(permission)));
}

/** Whether lists and details carry every field for this admin, or the trimmed set. */
export const seesFullRecords = (access: AdminAccess) => !TRIMMED_RECORD_ROLES.includes(access.roleTemplate as AdminRoleTemplate);

export const canOpenNav = (access: AdminAccess, id: NavId) => allows(access, NAV_ACCESS[id]);

export const isNavId = (value: string): value is NavId => Object.prototype.hasOwnProperty.call(NAV_ACCESS, value);
