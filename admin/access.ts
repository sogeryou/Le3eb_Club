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
 * What a signed-in admin needs before a page or form is drawn. The permission names are the
 * server's own type, so a name the server does not have fails to compile here. This decides
 * what is shown only; the server checks every request itself.
 */
type Need = null | 'SUPER_ADMIN' | AdminPermission | readonly AdminPermission[];

/** One entry per page; a list means any one of them is enough. */
export const NAV_ACCESS: Record<NavId, Need> = {
  dashboard: null,
  users: null,
  tickets: null,
  data: null,
  audit: null,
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
  overview: null,
  recharges: null,
  orders: null,
  companions: null,
  withdrawals: 'FINANCE_RECON',
  recharge_risk: 'RISK_REVIEW',
} as const satisfies Record<string, Need>;

/** The four forms in a user's detail panel. */
export const USER_FORM_ACCESS = {
  walletAdjust: 'RECHARGE_MANUAL',
  voucher: 'RECHARGE_MANUAL',
  accountStatus: 'RISK_REVIEW',
  profile: 'RISK_REVIEW',
} as const satisfies Record<string, AdminPermission>;

export type AdminAccess = { permissions: readonly string[]; roleTemplate?: string | null };

const SUPER_ADMIN: AdminRoleTemplate = 'SUPER_ADMIN';

export function allows(access: AdminAccess, need: Need): boolean {
  if (need === null) return true;
  if (need === 'SUPER_ADMIN') return access.roleTemplate === SUPER_ADMIN;
  return (typeof need === 'string' ? [need] : need).some(permission => access.permissions.includes(permission));
}

export const canOpenNav = (access: AdminAccess, id: NavId) => allows(access, NAV_ACCESS[id]);

export const isNavId = (value: string): value is NavId => Object.prototype.hasOwnProperty.call(NAV_ACCESS, value);
