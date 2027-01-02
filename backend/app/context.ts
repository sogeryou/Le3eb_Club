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
  contentWordlist?: import('../domain/contentWordlist.js').ContentWordlistFilter;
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
  companionGames: NonNullable<PersistedState['companionGames']>;
  companionServices: NonNullable<PersistedState['companionServices']>;
  gamePolicies: NonNullable<PersistedState['gamePolicies']>;
  playerApplications: NonNullable<PersistedState['playerApplications']>;
  playerDrafts: NonNullable<PersistedState['playerDrafts']>;
  agencyState: Pick<PersistedState, 'agencyMemberships' | 'agencies'>;
  playerMembership?: (userId: string) => { membershipId: string; agencyId: string; ownerId: string } | undefined;
  playerIdempotencyRecords: NonNullable<PersistedState['playerIdempotencyRecords']>;
  companionLevels: NonNullable<PersistedState['companionLevels']>;
  companionLevelSettlements: NonNullable<PersistedState['companionLevelSettlements']>;
  companionLoginDays: NonNullable<PersistedState['companionLoginDays']>;
  companionSettlementRuns: NonNullable<PersistedState['companionSettlementRuns']>;
  companionLevelConfigs: NonNullable<PersistedState['companionLevelConfigs']>;
  companionLevelService?: import('../domain/companionLevelService.js').CompanionLevelService;
  orders: PersistedState['orders'];
  conversations: PersistedState['conversations'];
  reviews: PersistedState['reviews'];
  riskEvents: PersistedState['riskEvents'];
  auditLogs: PersistedState['auditLogs'];
  communityPosts: PersistedState['communityPosts'];
  diamondPolicies: NonNullable<PersistedState['diamondPolicies']>;
  financeReviews: NonNullable<PersistedState['financeReviews']>;
  savedPayoutAccounts: NonNullable<PersistedState['savedPayoutAccounts']>;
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
  ledger: import('../domain/assetLedger.js').AssetLedgerService;
  ledgerState: import('../domain/assetLedger.js').LedgerStateSlice;
  getBanError: (user: UserEntity | undefined, module: BanModuleKey) => string | null;
  lifetimeRechargeUsdForUser: (userId: string) => number;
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
