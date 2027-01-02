import type { Region, RegionDecision, RegionStreak, RegionChangeRequest } from "../../shared/regions.js";
import type {
  ModerationAppealStatus,
  ModerationTakedownReasonCode,
  ModerationTargetType,
  ReportAttachmentMime,
} from '../../shared/moderation.js';
import type { RelationshipEdge, StoredSocialNotification } from './social.js';
import type { AdminBanner, bannerImageTypes } from '../../shared/homeBanners.js';
import type { DisputeAttachmentMime } from '../../shared/disputeAttachments.js';
import type { Playlink, RechargeOrder, Wallet, WalletTransaction } from '../../shared/types.js';
import type { DirectMessage } from '../../shared/directMessages.js';
import type { MoneyPolicySnapshot } from '../../shared/money.js';
import type {
  AssetAllocationEdge,
  AssetLedgerEntry,
  AssetLot,
  DebtObligation,
} from '../../shared/assetLedger.js';
import type { ServiceUnit } from '../../shared/serviceUnits.js';
import type { CouponGrant, CouponTemplate, DeviceBan, ExposureLog, StoredSystemNotification, SupportTicket } from '../routes/ops.js';

export type UserRole = 'USER' | 'PLAYER' | 'ADMIN';
export type AccountStatus = 'ACTIVE' | 'FROZEN' | 'RISK_HOLD';
export type BanModuleKey = 'ORDER' | 'ACCEPT_ORDER' | 'RECHARGE' | 'WITHDRAW' | 'PRIVATE_CHAT' | 'GROUP_CHAT' | 'POST';
export type AdminPermission =
  | "REGION_REVIEW"
  | 'TICKET_MANAGE'
  | 'BANNER_MANAGE'
  | 'COMPANION_REVIEW'
  | 'ORDER_OPERATE'
  | 'REVIEW_MODERATE'
  | 'RISK_REVIEW'
  | 'FINANCE_RECON'
  | 'RECHARGE_MANUAL';
export type AdminRoleTemplate = 'SUPER_ADMIN' | 'FINANCE_ADMIN' | 'RISK_ADMIN' | 'CONTENT_ADMIN' | 'SUPPORT_ADMIN';

export const ROLE_TEMPLATES: Record<AdminRoleTemplate, AdminPermission[]> = {
  SUPPORT_ADMIN: ['TICKET_MANAGE'],
  SUPER_ADMIN: ['TICKET_MANAGE', "REGION_REVIEW", 'BANNER_MANAGE', 'COMPANION_REVIEW', 'ORDER_OPERATE', 'REVIEW_MODERATE', 'RISK_REVIEW', 'FINANCE_RECON', 'RECHARGE_MANUAL'],
  FINANCE_ADMIN: ['FINANCE_RECON', 'RECHARGE_MANUAL'],
  RISK_ADMIN: ['RISK_REVIEW', 'ORDER_OPERATE'],
  CONTENT_ADMIN: ['BANNER_MANAGE', 'COMPANION_REVIEW', 'REVIEW_MODERATE']
};

export type DiamondPolicy = {
  id: string;
  version: number;
  rules: import('../policy/moneyConfig.js').DiamondRules;
  actorId: string;
  createdAt: number;
};

export type WithdrawalRequest = {
  id: string;
  userId: string;
  diamondAmount: number;
  feeUsd: number;
  payoutUsd: number;
  channel: string;
  status: 'PENDING' | 'APPROVED' | 'PAID' | 'REJECTED' | 'CANCELLED' | 'IN_TRANSIT' | 'FAILED_NOT_SENT' | 'FAILED_RETURNED';
  rules?: DiamondPolicy['rules'];
  policyId?: string;
  paidAt?: number;
  paidBy?: string;
  cancelledAt?: number;
  createdAt: number;
  reviewedAt?: number;
  reviewedBy?: string;
  adminNote?: string;
  orderRef?: string;
  accountSnapshot?: string;
  sealedReference?: string;
  sentAt?: number;
  sentBy?: string;
  orderRefFingerprint?: string;
  failedAt?: number;
  failedBy?: string;
  confirmation?: 'CHAIN_SUCCESS' | 'RECEIVED';
};

export type StoredReportAttachment = {
  id: string;
  key: string;
  mime: ReportAttachmentMime;
  name?: string;
};

export type StoredContentModeration = {
  status: 'ACTIVE' | 'TAKEN_DOWN';
  reasonCode?: ModerationTakedownReasonCode;
  supportNote?: string;
  reason?: string;
  takenDownAt?: number;
  takenDownBy?: string;
  restoredAt?: number;
  restoredBy?: string;
  reportId?: string;
  latestAppealId?: string;
};

export type ModerationAppeal = {
  id: string;
  targetType: ModerationTargetType;
  targetId: string;
  postId: string;
  authorUserId: string;
  reason: string;
  status: ModerationAppealStatus;
  createdAt: number;
  reviewedAt?: number;
  reviewedBy?: string;
  reviewNote?: string;
  takedownAt: number;
};

export type ModerationReport = {
  id: string;
  reporterUserId: string;
  targetType: 'USER' | 'ORDER' | 'COMPANION' | 'COMMUNITY_POST' | 'COMMUNITY_COMMENT';
  targetId: string;
  targetPostId?: string;
  reason: string;
  status: 'PENDING' | 'RESOLVED' | 'DISMISSED';
  createdAt: number;
  resolutionNote?: string;
  actionTaken?: 'NONE' | 'TAKEDOWN' | 'RESTORE';
  resolvedBy?: string;
  resolvedAt?: number;
  attachments?: StoredReportAttachment[];
};

export type StoredBanner = AdminBanner & {
  region?: Region;
  imageKey: string;
  mime: typeof bannerImageTypes[number];
};

export type StoredCommunityComment = {
  accountDeletedAt?: number;
  moderation?: StoredContentModeration;
  id: string;
  clientId: string;
  userId: string;
  content: string;
  timestamp: number;
  threadId?: string;
  replyToId?: string;
  deletedAt?: number;
  replyToUserId?: string;
  likedBy?: string[];
};

export type StoredCommunityPost = {
  accountDeletedAt?: number;
  moderation?: StoredContentModeration;
  id: string;
  clientId: string;
  userId: string;
  content: string;
  gameId: string | null;
  timestamp: number;
  editedAt?: number;
  deletedAt?: number;
  imageMimes: (typeof import('../../shared/community.js').communityImageTypes)[number][];
  likedBy: string[];
  favoritedBy?: string[];
  comments: StoredCommunityComment[];
};

export type CompanionGameStatus = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'REMOVED';

export type CompanionVoiceGreetingMetadata = {
  /** Read from the stored file when the application was submitted. */
  durationSec: number;
  /** `uploads/<userId>/player_voice/<32 hex>.wav`. Absent on rows saved before recordings were stored. */
  audioKey?: string;
  sourceGameId?: string | null;
};

export type CompanionGameEntity = {
  id: string;
  companionId: string;
  userId: string;
  gameId: string;
  gameName: string;
  status: CompanionGameStatus;
  approvedProfileVersion: number;
  gameAccountId?: string;
  rank?: string;
  role?: string;
  server?: string;
  platform?: string;
  style?: string;
  introduction: string;
  coverImageKey?: string;
  coverUrl?: string;
  coverIntro: string;
  voiceGreeting?: CompanionVoiceGreetingMetadata;
  pendingApplicationId?: string;
  pendingApplicationVersion?: number;
  latestRejectionReason?: string;
  createdAt: number;
  updatedAt: number;
  removedAt?: number;
};

export type CompanionServiceEntity = {
  id: string;
  companionId: string;
  companionGameId: string;
  userId: string;
  gameId: string;
  name: string;
  description: string;
  unit: ServiceUnit;
  unitPrice: number;
  listed: boolean;
  legacyServiceId?: string;
  deletedAt?: number;
  createdAt: number;
  updatedAt: number;
};

export type GameUnitPriceRangeConfig = {
  unit: ServiceUnit;
  minCoins: number;
  maxCoins: number;
  enabled: boolean;
};

export type GameServicePolicyEntity = {
  id: string;
  gameId: string;
  policyVersion: string;
  enabled: boolean;
  screenshotRequired: boolean;
  maxServicesPerGame: number;
  priceRanges: GameUnitPriceRangeConfig[];
  updatedAt: number;
  updatedBy?: string;
};

export type PlayerIdempotencyRecordEntity = {
  id: string;
  scope: string;
  userId: string;
  requestKey: string;
  requestHash: string;
  statusCode: number;
  responseBody?: Record<string, unknown>;
  createdAt: number;
};

export type CompanionLevelBreakdownSnapshot = {
  activity: number;
  service: number;
  totalEarned: number;
  decay: number;
  penalty: number;
  scoreDelta: number;
  tasks: {
    login: number;
    post: number;
    greet: number;
    reply: number;
    accept: number;
    newUsers: number;
    repeatUsers: number;
    rating: number;
    revenue: number;
  };
};

export type CompanionWeeklyStatsSnapshot = {
  loginDays: number;
  postDays: number;
  greetingsReplied: number;
  replyTimelyCount: number;
  replyTotalCount: number;
  responseRate: number | null;
  acceptTimelyCount: number;
  acceptTotalCount: number;
  acceptanceRate: number | null;
  newUsersServed: number;
  repeatUsersServed: number;
  totalStars: number;
  qualifyingOrderDiamonds: number;
  qualifyingOrderCount: number;
};

export type CompanionLevelEntity = {
  id: string;
  companionId: string;
  userId: string;
  level: number;
  score: number;
  justLeveledUpThisWeek: boolean;
  weeksWithoutOrder: number;
  consecutiveL1Weeks: number;
  lastSettledWeekKey?: string;
  lastSettledAt?: number;
  latestBreakdown?: CompanionLevelBreakdownSnapshot;
  latestWeeklyStats?: CompanionWeeklyStatsSnapshot;
  createdAt: number;
  updatedAt: number;
};

export type CompanionLevelSettlementEntity = {
  id: string;
  weekKey: string;
  weekStartAt: number;
  weekEndAt: number;
  companionId: string;
  userId: string;
  previousLevel: number;
  previousScore: number;
  newLevel: number;
  newScore: number;
  leveledUp: boolean;
  previousWeeksWithoutOrder: number;
  newWeeksWithoutOrder: number;
  breakdown: CompanionLevelBreakdownSnapshot;
  stats: CompanionWeeklyStatsSnapshot;
  settledAt: number;
};

export type CompanionLoginDayEntity = {
  id: string;
  userId: string;
  day: string;
  firstSeenAt: number;
};

export type CompanionSettlementRunEntity = {
  id: string;
  weekKey: string;
  weekStartAt: number;
  weekEndAt: number;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  startedAt: number;
  completedAt?: number;
  processedCount: number;
  skippedCount: number;
  totalCompanions: number;
  /** Why the week as a whole stopped. The kind of failure only: no names, e-mails or message content. */
  lastError?: string;
  /**
   * Companions the week was settled without, each still owed this week. An entry leaves the list
   * when that companion's week is settled; until then none of their later weeks are settled.
   */
  failures?: Array<{ companionId: string; error: string; failedAt: number }>;
};

export type CompanionLevelConfigEntity = {
  id: string;
  /** Pre-launch cutoff timestamp (ms); activity prior to this is never backfilled or scored. */
  launchedAt: number;
  /** Optional configurable exposure multiplier overrides keyed by level ('1'..'6'). */
  exposureMultipliers?: Record<string, number>;
  createdAt: number;
  updatedAt: number;
};

export type PersistedState = {
  regionRequests?: RegionChangeRequest[];
  communityPosts: StoredCommunityPost[];
  relationships: RelationshipEdge[];
  socialNotifications: StoredSocialNotification[];
  /** One row per greeting an approved companion sent to a new user. The Task Center counts these. */
  greetings?: {
    id: string;
    senderId: string;
    recipientId: string;
    textId: import('../../shared/greetings.js').GreetingTextId;
    /** Riyadh calendar day the greeting was sent on; the daily limit counts by it. */
    day: string;
    conversationId: string;
    createdAt: number;
    /** When the recipient first wrote back; until then the sender cannot write again. */
    repliedAt?: number;
  }[];
  pushDevices?: {
    id: string; userId: string; provider: 'fcm' | 'apns'; installationHash: string; tokenHash: string;
    epoch: number; authVersion: number; expiresAt: number;
  }[];
  systemNotifications?: StoredSystemNotification[];
  conversations: {
    id: string;
    participants: [string, string];
    messages: (DirectMessage & { clientId?: string })[];
    readThrough: Record<string, number>;
    createdAt: number;
  }[];
  schemaVersion: number;
  homeBanners: StoredBanner[];
  rechargeOrders: RechargeOrder[];
  wallets: Record<string, Wallet>;
  walletTransactions: WalletTransaction[];
  diamondWallets: Record<string, { userId: string; balance: number; frozenBalance?: number; lastUpdated: number }>;
  assetLedgerEntries?: AssetLedgerEntry[];
  assetLots?: AssetLot[];
  assetAllocationEdges?: AssetAllocationEdge[];
  debtObligations?: DebtObligation[];
  dailyRechargeLimits: Record<string, { amount: number; lastReset: number }>;
  users: Array<{
    id: string;
    username: string;
    authVersion?: number;
    deletionReview?: {
      phase: 'REQUEST' | 'EXECUTION'; reason: string; expectedRevision: string; observedRevision: string;
      createdAt: number; riskEventId: string; requestId?: string;
    };
    deletion?: {
      requestId: string;
      requestedAt: number;
      executeAfter: number;
      confirmedDiamonds: number;
      assetSnapshot: { purchasedCoins: number; giftedCoins: number; diamonds: number; revision: string } | { coins: number; diamonds: number; revision: string };
      communityMediaIds?: string[];
      anonymizedAt?: number;
      retentionReviewRequired?: boolean;
      avatarCleanupPending?: boolean;
      forfeited?: { purchasedCoins: number; giftedCoins: number; diamonds: number } | { coins: number; diamonds: number };
      /** Retention purge bookkeeping after the account is closed. Holds no profile data. */
      retention?: {
        hold?: { reasons: string[]; since: number };
        retain?: { reasonCode: 'LEGAL' | 'DISPUTE' | 'INVESTIGATION' | 'OTHER'; note?: string; setBy: string; setAt: number };
        profileFilesPurgedAt?: number;
        uploadLeftoversPurgedAt?: number;
        deviceBanKeys?: string[];
        sealedAuditIds?: string[];
      };
    };
    avatarUrl?: string;
    email: string;
    passwordHash: string;
    password?: string;
    passwordUpdatedAt?: number;
    tokenEpoch?: number;
    role: UserRole;
    adminRoleTemplate?: AdminRoleTemplate;
    permissions?: AdminPermission[];
    createdAt: number;
    gender?: 'M' | 'F' | 'U';
    phone?: string;
    country?: string; // Residence; never used as declared nationality.
    nationality?: string;
    region?: Region;
    regionDecision?: RegionDecision;
    regionStreak?: RegionStreak;
    regionReviewRequired?: boolean;
    regionRevision?: number;
    systemLanguage?: string;
    birthDate?: string;
    profileBio?: string;
    playlinks?: Playlink[];
    googleSubject?: string;
    emailLoginVerifiedAt?: number;
    /** Stable Apple team-scoped subject; optional for existing storage files. */
    appleSubject?: string;
    emailVerifiedAt?: number;
    lastLoginAt?: number;
    accountStatus?: AccountStatus;
    followCount?: number;
    deviceId?: string;
    deviceModel?: string;
    banModules?: Partial<Record<BanModuleKey, boolean>>;
    /** Settings > Notifications: only the switches the person has set; a missing switch is on. */
    notificationPreferences?: { message?: boolean; order?: boolean; system?: boolean; post?: boolean };
    /** True when the person turned off greetings from companions; they then leave the new-user list. */
    greetingsOff?: boolean;
  }>;
  sessions: Record<string, { token: string; userId: string; expiresAt: number; authVersion?: number }>;
  companions: Array<{
    id: string;
    userId: string;
    region?: Region;
    serviceLanguage?: string;
    gameName: string;
    intro: string;
    hourlyRate: number;
    /** What `hourlyRate` is charged per: hour or match. Absent on older rows = hour. Read with normalizeServiceUnit. */
    serviceUnit?: string;
    status: 'PENDING' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
    rejectionReason?: string;
    availability: 'ONLINE' | 'OFFLINE' | 'BUSY';
    firstApprovedAt?: number;
    suspended?: boolean;
    suspendedReason?: string;
    createdAt: number;
    updatedAt: number;
    services?: Array<{ id: string; name: string; unitPrice: number; unit: string }>;
  }>;
  companionGames?: CompanionGameEntity[];
  companionServices?: CompanionServiceEntity[];
  gamePolicies?: GameServicePolicyEntity[];
  agencies?: import('./agencies.js').AgencyState['agencies'];
  agencyOrderAttributions?: Array<{
    id: string; incomeEntryId: string; recipientId: string; settledAt: number; diamonds: number;
    agencyId?: string; membershipId?: string; ownerId?: string; ownerOrder: boolean;
  }>;
  agencyMemberships?: import('./agencies.js').AgencyState['agencyMemberships'];
  agencyApplications?: import('./agencies.js').AgencyState['agencyApplications'];
  agencyInvitations?: import('./agencies.js').AgencyState['agencyInvitations'];
  agencyCooldowns?: import('./agencies.js').AgencyState['agencyCooldowns'];
  agencyWrites?: import('./agencies.js').AgencyState['agencyWrites'];
  playerApplications?: import('./playerApplications.js').ApplicationRow[];
  playerDrafts?: import('./playerApplications.js').DraftRow[];
  playerIdempotencyRecords?: PlayerIdempotencyRecordEntity[];
  companionLevels?: CompanionLevelEntity[];
  companionLevelSettlements?: CompanionLevelSettlementEntity[];
  companionLoginDays?: CompanionLoginDayEntity[];
  companionSettlementRuns?: CompanionSettlementRunEntity[];
  companionLevelConfigs?: CompanionLevelConfigEntity[];
  orders: Array<{
    id: string;
    userId: string;
    companionId: string;
    gameId?: string;
    serviceId?: string;
    serviceName: string;
    gameName?: string;
    serviceUnit?: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    moneyPolicy?: MoneyPolicySnapshot;
    settlementDiamonds?: number;
    status: 'CREATED' | 'ACCEPTED' | 'IN_SERVICE' | 'AWAITING_COMPLETION' | 'COMPLETED' | 'CANCELLED' | 'DISPUTED';
    createdAt: number;
    acceptedAt?: number;
    startBy?: number;
    buyerStartConfirmedAt?: number;
    companionStartConfirmedAt?: number;
    startTimedOutFor?: 'buyer' | 'companion' | 'both';
    startException?: { reportedBy: 'buyer' | 'companion'; reason: string; reportedAt: number };
    startedAt?: number;
    /** When the order left IN_SERVICE (proof submitted, completed, stopped or cancelled). Absent on older rows. */
    serviceEndedAt?: number;
    completedAt?: number;
    cancelledAt?: number;
    disputeReason?: string;
    serviceDisputedAt?: number;
    disputeAttachments?: { id: string; name: string; mime: DisputeAttachmentMime }[];
    autoConfirmAt?: number;
    completionReminderSentAt?: number;
    completionProof?: { id: string; mime: 'image/jpeg' | 'image/png' | 'image/webp'; submittedAt: number };
    settlementDone?: boolean;
    fundingStatus?: 'HELD' | 'SPENT' | 'RELEASED';
    /** Historical holds only. New payments use the allocation edges. */
    coinSplit?: { purchased: number; gifted: number };
    acceptBy?: number;
    cancellationReason?: 'CANCELLED' | 'REJECTED' | 'ACCEPT_TIMEOUT' | 'START_TIMEOUT' | 'COMPANION_STOPPED' | 'ADMIN_CANCELLED';
    createRequestId?: string;
    createRequestSignature?: string;
    updatedAt?: number;
  }>;
  reviews: Array<{
    accountDeletedAt?: number;
    id: string;
    orderId: string;
    userId: string;
    companionId: string;
    rating: number;
    content: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    moderationReason?: string;
    createdAt: number;
    updatedAt?: number;
  }>;
  riskEvents: Array<{
    id: string;
    type: 'HIGH_FREQUENCY_RECHARGE' | 'ORDER_DISPUTE' | 'NEGATIVE_BALANCE' | 'ACCOUNT_DELETION_CONFLICT';
    relatedEntityId: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
    status: 'OPEN' | 'RESOLVED';
    description: string;
    createdAt: number;
    resolvedAt?: number;
    resolvedBy?: string;
  }>;
  auditLogs: Array<{
    id: string;
    actorUserId: string;
    action: string;
    targetType:
      | 'agency'
      | 'companion'
      | 'order'
      | 'review'
      | 'risk'
      | 'finance'
      | 'recharge'
      | 'user'
      | 'withdrawal'
      | 'report'
      | 'banner'
      | 'ticket'
      | 'community_post'
      | 'community_comment'
      | 'appeal';
    targetId: string;
    metadata?: Record<string, unknown>;
    timestamp: number;
    prevHash: string;
    hash: string;
  }>;
  diamondPolicies?: DiamondPolicy[];
  financeReviews?: Array<{
    id: string; submittedBy: string; createdAt: number; signature: string;
    kind: 'ADJUST' | 'VOUCHER' | 'ORDER' | 'GIFT';
    status: 'PENDING' | 'VERIFY' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
    userId: string; recipientId?: string; sourceId?: string; reason: string;
    coinDelta: number; diamondDelta: number; returnedDiamonds?: number; returnedCouponId?: string;
    decidedBy?: string; decidedAt?: number; decisionReason?: string; holdReason?: string;
  }>;
  savedPayoutAccounts?: Array<{ id: string; userId: string; envelope: string }>;
  withdrawalRequests: WithdrawalRequest[];
  moderationReports: ModerationReport[];
  moderationAppeals?: ModerationAppeal[];
  couponTemplates: CouponTemplate[];
  couponGrants: CouponGrant[];
  deviceBans: DeviceBan[];
  exposureLogs: ExposureLog[];
  tickets: SupportTicket[];
};

export type UserEntity = PersistedState['users'][number];
export type CompanionEntity = PersistedState['companions'][number];
export type OrderEntity = PersistedState['orders'][number];
export type ReviewEntity = PersistedState['reviews'][number];
export type RiskEventEntity = PersistedState['riskEvents'][number];
export type AuditLogEntity = PersistedState['auditLogs'][number];
