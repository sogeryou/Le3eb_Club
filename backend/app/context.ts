import type { SocialState } from '../domain/social.js';
import type express from 'express';
import type { RechargePackage, Wallet, WalletTransaction } from '../../shared/types.js';
import type { CouponGrant, CouponTemplate, DeviceBan, ExposureLog, StoredSystemNotification, SupportTicket } from '../routes/ops.js';
import type {
  AdminPermission,
  BanModuleKey,
  PersistedState,
  UserEntity,
  UserRole,
} from '../domain/types.js';

export type SendError = (
  res: express.Response,
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>
) => unknown;

export type AppContext = {
  regionRequests: NonNullable<PersistedState["regionRequests"]>;
  social: SocialState;
  rechargePackages: RechargePackage[];
  rechargeOrders: PersistedState['rechargeOrders'];
  wallets: PersistedState['wallets'];
  walletTransactions: WalletTransaction[];
  diamondWallets: PersistedState['diamondWallets'];
  dailyRechargeLimits: PersistedState['dailyRechargeLimits'];
  maxDailyRecharge: number;
  users: PersistedState['users'];
  sessions: PersistedState['sessions'];
  companions: PersistedState['companions'];
  orders: PersistedState['orders'];
  conversations: PersistedState['conversations'];
  reviews: PersistedState['reviews'];
  riskEvents: PersistedState['riskEvents'];
  auditLogs: PersistedState['auditLogs'];
  communityPosts: PersistedState['communityPosts'];
  withdrawalRequests: PersistedState['withdrawalRequests'];
  moderationReports: PersistedState['moderationReports'];
  moderationAppeals: NonNullable<PersistedState['moderationAppeals']>;
  couponTemplates: CouponTemplate[];
  couponGrants: CouponGrant[];
  deviceBans: DeviceBan[];
  exposureLogs: ExposureLog[];
  tickets: SupportTicket[];
  systemNotifications: StoredSystemNotification[];
  exposureImpressions24h: Map<string, number>;
  exposureClicks24h: Map<string, number>;
  persistState: () => void;
  authMiddleware: express.RequestHandler;
  requireAdmin: (permission?: AdminPermission) => express.RequestHandler;
  sendError: SendError;
  createToken: () => string;
  getUserById: (userId: string) => UserEntity | undefined;
  toPublicUser: (
    user:
      | { id: string; username: string; avatarUrl?: string; email: string; role: UserRole; passwordHash?: string; adminRoleTemplate?: string; permissions?: AdminPermission[] }
      | undefined
  ) => {
    id: string;
    username: string;
    avatarUrl: string | null;
    email: string;
    role: UserRole;
    adminRoleTemplate?: string;
    permissions: AdminPermission[];
    hasPassword: boolean;
  } | null;
  getWallet: (userId: string) => Wallet;
  addCoins: (userId: string, amount: number, referenceId: string, description: string) => WalletTransaction;
  getBanError: (user: UserEntity | undefined, module: BanModuleKey) => string | null;
  lifetimeRechargeUsdForUser: (userId: string) => number;
  adjustCoinsDelta: (
    userId: string,
    delta: number,
    referenceId: string,
    description: string,
    bucket?: 'PURCHASED' | 'GIFTED'
  ) => { ok: true } | { ok: false; error: string };
  adjustDiamondDelta: (
    userId: string,
    delta: number,
    referenceId: string,
    description: string
  ) => { ok: true } | { ok: false; error: string };
  appendAuditLog: (
    actorUserId: string,
    action: string,
    targetType: PersistedState['auditLogs'][number]['targetType'],
    targetId: string,
    metadata?: Record<string, unknown>
  ) => void;
  createRiskEvent: (
    type: PersistedState['riskEvents'][number]['type'],
    relatedEntityId: string,
    severity: PersistedState['riskEvents'][number]['severity'],
    description: string
  ) => void;
};
