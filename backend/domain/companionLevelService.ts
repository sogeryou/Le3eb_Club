import {
  COMPANION_LEVEL_TIERS,
  COMPANION_LEVEL_TIMEZONE,
  FIVE_MINUTES_MS,
  WEEK_MS,
  ACTIVITY_WEEKLY_CAP_PTS,
  evaluateWeeklyTasks,
  nextSettlementTimestamp,
  nextTierOf,
  previousRiyadhWeekBounds,
  resolveExposureProfile,
  riyadhCalendarDay,
  riyadhDayStartMs,
  riyadhWeekBounds,
  riyadhWeekBoundsFromKey,
  settleCompanionWeek,
  tierOf,
  type CompanionLevelTierRule,
  type CompanionTaskEvaluation,
  type LevelId,
  type RankingPoolKey,
  type RiyadhWeekBounds,
} from '../../shared/companionLevelRules.js';
import type { PlayerRanking } from '../../shared/types.js';
import type {
  CompanionEntity,
  CompanionLevelBreakdownSnapshot,
  CompanionLevelEntity,
  CompanionLevelSettlementEntity,
  CompanionWeeklyStatsSnapshot,
  OrderEntity,
  PersistedState,
} from './types.js';

export interface GreetingCountQuery {
  companionUserId: string;
  companionId: string;
  weekKey: string;
  /** Effective inclusive start timestamp (ms), clamped by launch cutoff & approval time. */
  weekStartAt: number;
  /** Exclusive end timestamp (ms). */
  weekEndAt: number;
}

/**
 * Clean service hook supplied by the New Users Greeting module (PR #136) or tests.
 * Counts distinct greeted new users who actually replied within [weekStartAt, weekEndAt).
 */
export interface GreetingCountProvider {
  countRepliedGreetings(query: GreetingCountQuery): number;
}

/** Minimal greeting row shape matching `feat/new-users-greeting` (`state.greetings`). */
export interface GreetingRecordLike {
  senderId: string;
  recipientId: string;
  createdAt: number;
  repliedAt?: number;
}

export function createStateGreetingCountProvider(
  readGreetings: () => ReadonlyArray<GreetingRecordLike> | undefined,
): GreetingCountProvider {
  return {
    countRepliedGreetings({ companionUserId, weekStartAt, weekEndAt }) {
      const rows = readGreetings();
      if (!rows || rows.length === 0 || weekStartAt >= weekEndAt) return 0;
      const repliedUsers = new Set<string>();
      for (const row of rows) {
        if (row.senderId !== companionUserId) continue;
        if (typeof row.repliedAt !== 'number' || !Number.isFinite(row.repliedAt)) continue;
        if (row.repliedAt >= weekStartAt && row.repliedAt < weekEndAt) {
          repliedUsers.add(row.recipientId);
        }
      }
      return repliedUsers.size;
    },
  };
}

export interface CompanionLevelServiceOptions {
  greetingCountProvider?: GreetingCountProvider;
  clock?: () => number;
}

export interface CompanionLevelExposureInfo {
  level: LevelId | null;
  pool: Exclude<RankingPoolKey, 'SUBGAME'>;
  multiplier: number;
  isUnrankedDefault: boolean;
}

export interface CompanionCurrentWeekEstimate {
  weekKey: string;
  weekStartAt: number;
  weekEndAt: number;
  nextSettlementAt: number;
  timezone: typeof COMPANION_LEVEL_TIMEZONE;
  currentLevel: LevelId;
  currentScore: number;
  isRanked: boolean;
  earned: {
    activity: number;
    service: number;
    total: number;
    activityCap: number;
  };
  projectedDecay: number;
  projectedPenalty: number;
  projectedWeeksWithoutOrder: number;
  projectedScore: number;
  projectedLevel: LevelId;
  willLevelUp: boolean;
  dropLevelRisk: boolean;
  breakdown: CompanionLevelBreakdownSnapshot;
  stats: CompanionWeeklyStatsSnapshot;
}

export interface CompanionLevelSummaryResponse {
  companionId: string;
  isRanked: boolean;
  level: LevelId;
  levelLabel: string;
  levelName: string;
  score: number;
  nextLevel: {
    level: LevelId;
    label: string;
    name: string;
    minScore: number;
    pointsRemaining: number;
  } | null;
  exposure: {
    pool: Exclude<RankingPoolKey, 'SUBGAME'>;
    multiplier: number;
    isUnrankedDefault: boolean;
  };
  justLeveledUpThisWeek: boolean;
  weeksWithoutOrder: number;
  lastSettledWeekKey: string | null;
  lastSettledAt: number | null;
  currentWeek: {
    weekKey: string;
    weekStartAt: number;
    weekEndAt: number;
    nextSettlementAt: number;
    timezone: typeof COMPANION_LEVEL_TIMEZONE;
    earned: {
      activity: number;
      service: number;
      total: number;
      activityCap: number;
    };
    estimate: {
      projectedScore: number;
      projectedLevel: LevelId;
      projectedDecay: number;
      projectedPenalty: number;
      projectedWeeksWithoutOrder: number;
      willLevelUp: boolean;
      dropLevelRisk: boolean;
    };
  };
  latestBreakdown: CompanionLevelBreakdownSnapshot | null;
  tiers: ReadonlyArray<CompanionLevelTierRule>;
  /** Compatibility projection matching shared PlayerRanking. */
  ranking: PlayerRanking;
}

export interface CompanionTaskProgressResponse {
  companionId: string;
  weekKey: string;
  weekStartAt: number;
  weekEndAt: number;
  nextSettlementAt: number;
  timezone: typeof COMPANION_LEVEL_TIMEZONE;
  giftIncomeCountsForPoints: false;
  activityCap: number;
  activityEarned: number;
  activityCapRemaining: number;
  serviceEarned: number;
  totalEarned: number;
  activityTasks: CompanionTaskEvaluation['activityTasks'];
  serviceTasks: CompanionTaskEvaluation['serviceTasks'];
  tasks: CompanionTaskEvaluation['tasks'];
  stats: CompanionWeeklyStatsSnapshot;
}

export interface CompanionLevelBreakdownResponse {
  companionId: string;
  timezone: typeof COMPANION_LEVEL_TIMEZONE;
  currentWeek: {
    weekKey: string;
    weekStartAt: number;
    weekEndAt: number;
    settled: false;
    breakdown: CompanionLevelBreakdownSnapshot;
    stats: CompanionWeeklyStatsSnapshot;
  };
  history: Array<{
    weekKey: string;
    weekStartAt: number;
    weekEndAt: number;
    settled: true;
    settledAt: number;
    previousLevel: LevelId;
    previousScore: number;
    newLevel: LevelId;
    newScore: number;
    leveledUp: boolean;
    breakdown: CompanionLevelBreakdownSnapshot;
    stats: CompanionWeeklyStatsSnapshot;
  }>;
}

export interface WeeklySettlementSummary {
  weekKey: string;
  weekStartAt: number;
  weekEndAt: number;
  status: 'COMPLETED' | 'SKIPPED_PRE_LAUNCH';
  alreadyCompleted: boolean;
  processedCount: number;
  skippedCount: number;
  totalCompanions: number;
  /** Present only when the week was settled without some companions; see `CompanionSettlementRunEntity.failures`. */
  failedCompanions?: number;
}

/** What operations see about weekly settlement. */
export interface SettlementStatus {
  lastCompletedWeekKey: string | null;
  lastCompletedAt: number | null;
  /** Ended weeks that stopped with an error, oldest first. */
  failedWeeks: Array<{ weekKey: string; lastError: string | null }>;
  /** Ended weeks not settled yet, failed ones included, oldest first. */
  pendingWeeks: string[];
  /** Companion-weeks settled weeks still owe (one companion owing two weeks counts twice). */
  pendingCompanions: number;
  /** The next scheduled Monday settlement. */
  nextSettlementAt: number;
}

type StateWithOptionalGreetings = PersistedState & {
  greetings?: GreetingRecordLike[];
};

function clampLevelId(level: number): LevelId {
  if (level >= 6) return 6;
  if (level <= 1) return 1;
  return Math.floor(level) as LevelId;
}

function orderCompletedTimestamp(order: OrderEntity): number {
  return order.completedAt ?? order.updatedAt ?? order.createdAt;
}

function orderQualifyingDiamonds(order: OrderEntity): number {
  const value = order.settlementDiamonds ?? order.totalPrice;
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function buildBreakdownSnapshot(
  evaluation: CompanionTaskEvaluation,
  decay: number,
  penalty: number,
  scoreDelta: number,
): CompanionLevelBreakdownSnapshot {
  return {
    activity: evaluation.activityPoints,
    service: evaluation.servicePoints,
    totalEarned: evaluation.totalEarned,
    decay,
    penalty,
    scoreDelta,
    tasks: { ...evaluation.taskPoints },
  };
}

export function createCompanionLevelService(
  state: PersistedState,
  persistState: () => void,
  options: CompanionLevelServiceOptions = {},
) {
  const clock = options.clock ?? Date.now;
  let greetingProvider: GreetingCountProvider = options.greetingCountProvider
    ?? createStateGreetingCountProvider(() => (state as StateWithOptionalGreetings).greetings);

  const ensureCollections = () => {
    state.companionLevels ??= [];
    state.companionLevelSettlements ??= [];
    state.companionLoginDays ??= [];
    state.companionSettlementRuns ??= [];
    state.companionLevelConfigs ??= [];
  };

  const getLaunchCutoff = (): number => {
    ensureCollections();
    const cfg = state.companionLevelConfigs![0];
    return cfg && Number.isFinite(cfg.launchedAt) ? cfg.launchedAt : 0;
  };

  const getExposureMultipliers = (): Partial<Record<LevelId, number>> | undefined => {
    ensureCollections();
    const raw = state.companionLevelConfigs![0]?.exposureMultipliers;
    if (!raw || typeof raw !== 'object') return undefined;
    const result: Partial<Record<LevelId, number>> = {};
    for (const lvl of [1, 2, 3, 4, 5, 6] as const) {
      const value = raw[String(lvl)];
      if (typeof value === 'number' && Number.isFinite(value) && value >= 1.0) {
        result[lvl] = value;
      }
    }
    return Object.keys(result).length > 0 ? result : undefined;
  };

  const findStoredLevel = (companionId: string): CompanionLevelEntity | undefined => {
    ensureCollections();
    return state.companionLevels!.find(row => row.companionId === companionId);
  };

  const refundedOrderIds = (asOfMs?: number): Set<string> => {
    const refunded = new Set<string>();
    for (const tx of state.walletTransactions) {
      if ((tx.type === 'REFUND' || tx.type === 'STORE_REFUND') && tx.referenceId) {
        if (asOfMs !== undefined && tx.timestamp >= asOfMs) continue;
        refunded.add(tx.referenceId);
      }
    }
    return refunded;
  };

  const isQualifyingOrder = (order: OrderEntity, refunded: Set<string>): boolean => {
    if (order.status !== 'COMPLETED') return false;
    if (order.fundingStatus === 'RELEASED') return false;
    if (refunded.has(order.id)) return false;
    return true;
  };

  const effectiveTrackingStart = (companion: CompanionEntity, weekStartAt: number): number => {
    return Math.max(weekStartAt, getLaunchCutoff(), companion.firstApprovedAt ?? 0);
  };

  /**
   * Records a deduplicated Asia/Riyadh login day for an approved companion.
   * No-op (zero disk writes) when already recorded for today or for non-companion users.
   */
  const recordCompanionLoginDay = (userId: string, timestampMs = clock()): boolean => {
    ensureCollections();
    const user = state.users.find(u => u.id === userId);
    if (!user || user.role === 'ADMIN' || user.deletion || (user.accountStatus && user.accountStatus !== 'ACTIVE')) {
      return false;
    }
    const approved = state.companions.some(c => c.userId === userId && c.status === 'APPROVED');
    if (!approved) return false;
    const day = riyadhCalendarDay(timestampMs);
    const id = `${userId}:${day}`;
    if (state.companionLoginDays!.some(row => row.id === id)) return false;
    const entry = { id, userId, day, firstSeenAt: timestampMs };
    state.companionLoginDays!.push(entry);
    try {
      persistState();
    } catch (error) {
      const idx = state.companionLoginDays!.lastIndexOf(entry);
      if (idx !== -1) state.companionLoginDays!.splice(idx, 1);
      throw error;
    }
    return true;
  };

  const computeWeeklyStatsForCompanion = (
    companion: CompanionEntity,
    bounds: RiyadhWeekBounds,
    nowCapMs?: number,
  ): CompanionWeeklyStatsSnapshot => {
    ensureCollections();
    const effectiveStart = effectiveTrackingStart(companion, bounds.weekStartAt);
    const windowEnd = nowCapMs !== undefined ? Math.min(bounds.weekEndAt, nowCapMs) : bounds.weekEndAt;
    if (effectiveStart >= windowEnd) {
      return {
        loginDays: 0,
        postDays: 0,
        greetingsReplied: 0,
        replyTimelyCount: 0,
        replyTotalCount: 0,
        responseRate: null,
        acceptTimelyCount: 0,
        acceptTotalCount: 0,
        acceptanceRate: null,
        newUsersServed: 0,
        repeatUsersServed: 0,
        totalStars: 0,
        qualifyingOrderDiamonds: 0,
        qualifyingOrderCount: 0,
      };
    }

    // 1. Daily Login (distinct Asia/Riyadh days in week, on/after effectiveStart)
    const loginDaySet = new Set<string>();
    for (const row of state.companionLoginDays!) {
      if (row.userId !== companion.userId) continue;
      if (row.firstSeenAt < effectiveStart || row.firstSeenAt >= windowEnd) continue;
      let dayStart: number;
      try {
        dayStart = riyadhDayStartMs(row.day);
      } catch {
        continue;
      }
      if (dayStart >= bounds.weekStartAt && dayStart < bounds.weekEndAt) {
        loginDaySet.add(row.day);
      }
    }

    // 2. Daily Post (max 1 counted post per Asia/Riyadh calendar day; deleted posts do NOT deduct points)
    const postDaySet = new Set<string>();
    for (const post of state.communityPosts) {
      if (post.userId !== companion.userId) continue;
      if (post.timestamp < effectiveStart || post.timestamp >= windowEnd) continue;
      postDaySet.add(riyadhCalendarDay(post.timestamp));
    }

    // 3. Greet New Users (only greetings where the new user actually replied; distinct per user)
    const rawGreetings = greetingProvider.countRepliedGreetings({
      companionUserId: companion.userId,
      companionId: companion.id,
      weekKey: bounds.weekKey,
      weekStartAt: effectiveStart,
      weekEndAt: windowEnd,
    });
    const greetingsReplied = Number.isFinite(rawGreetings) ? Math.max(0, Math.floor(rawGreetings)) : 0;

    // 4. Reply Rate (5 min): inbound peer message turns starting in [effectiveStart, windowEnd)
    let replyTimelyCount = 0;
    let replyTotalCount = 0;
    for (const conv of state.conversations) {
      if (!conv.participants.includes(companion.userId)) continue;
      const orderedMsgs = [...conv.messages].sort((a, b) => a.createdAt - b.createdAt || a.sequence - b.sequence);
      let awaitingTurnStart: number | null = null;
      for (const msg of orderedMsgs) {
        if (msg.senderId !== companion.userId) {
          if (awaitingTurnStart === null) {
            awaitingTurnStart = msg.createdAt;
          }
        } else if (awaitingTurnStart !== null) {
          if (awaitingTurnStart >= effectiveStart && awaitingTurnStart < windowEnd) {
            replyTotalCount += 1;
            if (msg.createdAt - awaitingTurnStart <= FIVE_MINUTES_MS) {
              replyTimelyCount += 1;
            }
          }
          awaitingTurnStart = null;
        }
      }
      if (awaitingTurnStart !== null && awaitingTurnStart >= effectiveStart && awaitingTurnStart < windowEnd) {
        replyTotalCount += 1;
      }
    }
    const responseRate = replyTotalCount > 0 ? Number((replyTimelyCount / replyTotalCount).toFixed(4)) : null;

    // 5. Acceptance Rate (5 min): exclude buyer-cancelled orders within 5 min before companion response
    let acceptTimelyCount = 0;
    let acceptTotalCount = 0;
    for (const order of state.orders) {
      if (order.companionId !== companion.id) continue;
      if (order.createdAt < effectiveStart || order.createdAt >= windowEnd) continue;
      const buyerCancelledQuicklyBeforeResponse =
        order.status === 'CANCELLED'
        && order.cancellationReason === 'CANCELLED'
        && order.acceptedAt === undefined
        && order.cancelledAt !== undefined
        && (order.cancelledAt - order.createdAt) <= FIVE_MINUTES_MS;
      if (buyerCancelledQuicklyBeforeResponse) continue;
      acceptTotalCount += 1;
      if (order.acceptedAt !== undefined && (order.acceptedAt - order.createdAt) <= FIVE_MINUTES_MS) {
        acceptTimelyCount += 1;
      }
    }
    const acceptanceRate = acceptTotalCount > 0 ? Number((acceptTimelyCount / acceptTotalCount).toFixed(4)) : null;

    // 6 & 7 & 9. Qualifying completed non-refunded orders as-of windowEnd (new users, repeat users, order revenue)
    const refunded = refundedOrderIds(windowEnd);
    const companionQualifyingOrders = state.orders.filter(
      o => o.companionId === companion.id
        && isQualifyingOrder(o, refunded)
        && orderCompletedTimestamp(o) < windowEnd,
    );
    const qualifyingOrderIdSet = new Set(companionQualifyingOrders.map(o => o.id));

    // Earliest-ever completed non-refunded order per buyer with this companion (for "new user" definition)
    const firstCompletedByBuyer = new Map<string, number>();
    for (const order of companionQualifyingOrders) {
      const doneAt = orderCompletedTimestamp(order);
      const prev = firstCompletedByBuyer.get(order.userId);
      if (prev === undefined || doneAt < prev) {
        firstCompletedByBuyer.set(order.userId, doneAt);
      }
    }

    const newBuyerSet = new Set<string>();
    const repeatBuyerSet = new Set<string>();
    let qualifyingOrderDiamonds = 0;
    let qualifyingOrderCount = 0;

    for (const order of companionQualifyingOrders) {
      const doneAt = orderCompletedTimestamp(order);
      if (doneAt < effectiveStart || doneAt >= windowEnd) continue;
      qualifyingOrderCount += 1;
      qualifyingOrderDiamonds += orderQualifyingDiamonds(order);

      const firstEver = firstCompletedByBuyer.get(order.userId)!;
      if (firstEver >= bounds.weekStartAt && firstEver < bounds.weekEndAt) {
        // First-ever completed order with this companion is in this week: count ONLY as New User.
        newBuyerSet.add(order.userId);
      } else if (firstEver < bounds.weekStartAt) {
        // Buyer already completed an order with this companion in an earlier week: Repeat User.
        repeatBuyerSet.add(order.userId);
      }
    }

    // 8. Weekly Rating Stars (approved reviews for qualifying non-refunded orders)
    let totalStars = 0;
    for (const review of state.reviews) {
      if (review.companionId !== companion.id) continue;
      if (review.status !== 'APPROVED') continue;
      if (!qualifyingOrderIdSet.has(review.orderId)) continue;
      if (review.createdAt < effectiveStart || review.createdAt >= windowEnd) continue;
      if (Number.isFinite(review.rating) && review.rating > 0) {
        totalStars += Math.floor(review.rating);
      }
    }

    return {
      loginDays: loginDaySet.size,
      postDays: postDaySet.size,
      greetingsReplied,
      replyTimelyCount,
      replyTotalCount,
      responseRate,
      acceptTimelyCount,
      acceptTotalCount,
      acceptanceRate,
      newUsersServed: newBuyerSet.size,
      repeatUsersServed: repeatBuyerSet.size,
      totalStars,
      qualifyingOrderDiamonds,
      qualifyingOrderCount,
    };
  };

  /**
   * Resolves the real stored companion level & exposure profile for recommendation ranking.
   * Companions with no settled level record yet receive the fair unranked default (NORMAL, 1.0x).
   */
  const getExposureForCompanion = (companionId: string): CompanionLevelExposureInfo => {
    const stored = findStoredLevel(companionId);
    const level: LevelId | null = stored ? clampLevelId(stored.level) : null;
    const profile = resolveExposureProfile(level, getExposureMultipliers());
    return {
      level,
      pool: profile.pool,
      multiplier: profile.multiplier,
      isUnrankedDefault: profile.isUnrankedDefault,
    };
  };

  const getCurrentWeekEstimate = (companion: CompanionEntity, nowMs = clock()): CompanionCurrentWeekEstimate => {
    const bounds = riyadhWeekBounds(nowMs);
    const stored = findStoredLevel(companion.id);
    const isRanked = Boolean(stored);
    const currentLevel: LevelId = stored ? clampLevelId(stored.level) : 1;
    const currentScore = stored ? Math.max(0, Math.floor(stored.score)) : 0;
    const justLeveledUpThisWeek = stored?.justLeveledUpThisWeek ?? false;
    const currentWeeksWithoutOrder = stored?.weeksWithoutOrder ?? 0;

    const stats = computeWeeklyStatsForCompanion(companion, bounds, nowMs);
    const isPartialOnboardingWeek = !isRanked && (companion.firstApprovedAt ?? companion.createdAt) > bounds.weekStartAt;
    const projected = settleCompanionWeek(
      {
        isRanked,
        level: currentLevel,
        score: currentScore,
        justLeveledUpLastWeek: justLeveledUpThisWeek,
        weeksWithoutOrder: currentWeeksWithoutOrder,
        consecutiveL1Weeks: stored?.consecutiveL1Weeks ?? 0,
      },
      stats,
      { isPartialOnboardingWeek },
    );
    const breakdown = buildBreakdownSnapshot(
      projected.evaluation,
      projected.decayPoints,
      projected.penaltyPoints,
      projected.scoreDelta,
    );

    return {
      weekKey: bounds.weekKey,
      weekStartAt: bounds.weekStartAt,
      weekEndAt: bounds.weekEndAt,
      nextSettlementAt: nextSettlementTimestamp(nowMs),
      timezone: COMPANION_LEVEL_TIMEZONE,
      currentLevel,
      currentScore,
      isRanked,
      earned: {
        activity: projected.evaluation.activityPoints,
        service: projected.evaluation.servicePoints,
        total: projected.evaluation.totalEarned,
        activityCap: ACTIVITY_WEEKLY_CAP_PTS,
      },
      projectedDecay: projected.decayPoints,
      projectedPenalty: projected.penaltyPoints,
      projectedWeeksWithoutOrder: projected.newWeeksWithoutOrder,
      projectedScore: projected.newScore,
      projectedLevel: projected.newLevel,
      willLevelUp: projected.leveledUp,
      dropLevelRisk: isRanked && currentLevel > 1 && projected.newLevel < currentLevel,
      breakdown,
      stats,
    };
  };

  const getMyLevelSummary = (companion: CompanionEntity, nowMs = clock()): CompanionLevelSummaryResponse => {
    const stored = findStoredLevel(companion.id);
    const estimate = getCurrentWeekEstimate(companion, nowMs);
    const isRanked = Boolean(stored);
    const level: LevelId = stored ? clampLevelId(stored.level) : 1;
    const score = stored ? Math.max(0, Math.floor(stored.score)) : 0;
    const tier = tierOf(level);
    const next = nextTierOf(level);
    const exposure = getExposureForCompanion(companion.id);

    const ranking: PlayerRanking = {
      level,
      score,
      justLeveledUpThisWeek: stored?.justLeveledUpThisWeek ?? false,
      weeksWithoutOrder: stored?.weeksWithoutOrder ?? 0,
      weeklyPointsBreakdown: stored?.latestBreakdown
        ? {
            activity: stored.latestBreakdown.activity,
            service: stored.latestBreakdown.service,
            decay: stored.latestBreakdown.decay,
            penalty: stored.latestBreakdown.penalty,
          }
        : {
            activity: estimate.earned.activity,
            service: estimate.earned.service,
            decay: estimate.projectedDecay,
            penalty: estimate.projectedPenalty,
          },
      weeklyStats: {
        logins: estimate.stats.loginDays,
        posts: estimate.stats.postDays,
        greetings: estimate.stats.greetingsReplied,
        responseRate: estimate.stats.responseRate ?? 0,
        acceptanceRate: estimate.stats.acceptanceRate ?? 0,
        newUsersServed: estimate.stats.newUsersServed,
        repeatUsersServed: estimate.stats.repeatUsersServed,
        rating: estimate.stats.totalStars,
        totalStars: estimate.stats.totalStars,
        giftIncome: 0,
        totalIncome: estimate.stats.qualifyingOrderDiamonds,
        noOrderWeeks: stored?.weeksWithoutOrder ?? 0,
        consecutiveL1Weeks: stored?.consecutiveL1Weeks ?? 0,
      },
      status: 'ACTIVE',
      lastUpdateTimestamp: stored?.updatedAt ?? nowMs,
    };

    return {
      companionId: companion.id,
      isRanked,
      level,
      levelLabel: tier.label,
      levelName: tier.name,
      score,
      nextLevel: next
        ? {
            level: next.level,
            label: next.label,
            name: next.name,
            minScore: next.scoreMin,
            pointsRemaining: Math.max(0, next.scoreMin - score),
          }
        : null,
      exposure: {
        pool: exposure.pool,
        multiplier: exposure.multiplier,
        isUnrankedDefault: exposure.isUnrankedDefault,
      },
      justLeveledUpThisWeek: stored?.justLeveledUpThisWeek ?? false,
      weeksWithoutOrder: stored?.weeksWithoutOrder ?? 0,
      lastSettledWeekKey: stored?.lastSettledWeekKey ?? null,
      lastSettledAt: stored?.lastSettledAt ?? null,
      currentWeek: {
        weekKey: estimate.weekKey,
        weekStartAt: estimate.weekStartAt,
        weekEndAt: estimate.weekEndAt,
        nextSettlementAt: estimate.nextSettlementAt,
        timezone: COMPANION_LEVEL_TIMEZONE,
        earned: estimate.earned,
        estimate: {
          projectedScore: estimate.projectedScore,
          projectedLevel: estimate.projectedLevel,
          projectedDecay: estimate.projectedDecay,
          projectedPenalty: estimate.projectedPenalty,
          projectedWeeksWithoutOrder: estimate.projectedWeeksWithoutOrder,
          willLevelUp: estimate.willLevelUp,
          dropLevelRisk: estimate.dropLevelRisk,
        },
      },
      latestBreakdown: stored?.latestBreakdown ?? null,
      tiers: COMPANION_LEVEL_TIERS,
      ranking,
    };
  };

  const getMyTaskProgress = (companion: CompanionEntity, nowMs = clock()): CompanionTaskProgressResponse => {
    const bounds = riyadhWeekBounds(nowMs);
    const stats = computeWeeklyStatsForCompanion(companion, bounds, nowMs);
    const evaluation = evaluateWeeklyTasks(stats);
    return {
      companionId: companion.id,
      weekKey: bounds.weekKey,
      weekStartAt: bounds.weekStartAt,
      weekEndAt: bounds.weekEndAt,
      nextSettlementAt: nextSettlementTimestamp(nowMs),
      timezone: COMPANION_LEVEL_TIMEZONE,
      giftIncomeCountsForPoints: false,
      activityCap: evaluation.activityCap,
      activityEarned: evaluation.activityPoints,
      activityCapRemaining: evaluation.activityCapRemaining,
      serviceEarned: evaluation.servicePoints,
      totalEarned: evaluation.totalEarned,
      activityTasks: evaluation.activityTasks,
      serviceTasks: evaluation.serviceTasks,
      tasks: evaluation.tasks,
      stats,
    };
  };

  const getMyBreakdown = (
    companion: CompanionEntity,
    options?: { weekKey?: string; limit?: number; nowMs?: number },
  ): CompanionLevelBreakdownResponse => {
    ensureCollections();
    const nowMs = options?.nowMs ?? clock();
    const estimate = getCurrentWeekEstimate(companion, nowMs);
    const limit = Math.max(1, Math.min(52, Math.floor(options?.limit ?? 12)));
    const matching = state.companionLevelSettlements!
      .filter(s => s.companionId === companion.id && (!options?.weekKey || s.weekKey === options.weekKey))
      .sort((a, b) => b.weekStartAt - a.weekStartAt || b.settledAt - a.settledAt)
      .slice(0, limit);

    return {
      companionId: companion.id,
      timezone: COMPANION_LEVEL_TIMEZONE,
      currentWeek: {
        weekKey: estimate.weekKey,
        weekStartAt: estimate.weekStartAt,
        weekEndAt: estimate.weekEndAt,
        settled: false,
        breakdown: estimate.breakdown,
        stats: estimate.stats,
      },
      history: matching.map(row => ({
        weekKey: row.weekKey,
        weekStartAt: row.weekStartAt,
        weekEndAt: row.weekEndAt,
        settled: true as const,
        settledAt: row.settledAt,
        previousLevel: clampLevelId(row.previousLevel),
        previousScore: row.previousScore,
        newLevel: clampLevelId(row.newLevel),
        newScore: row.newScore,
        leveledUp: row.leveledUp,
        breakdown: row.breakdown,
        stats: row.stats,
      })),
    };
  };

  const ensureLaunchConfig = (nowMs = clock()): number => {
    ensureCollections();
    const existing = state.companionLevelConfigs![0];
    if (existing && Number.isFinite(existing.launchedAt) && existing.launchedAt > 0) {
      return existing.launchedAt;
    }
    if (existing) {
      return existing.launchedAt;
    }
    const entry = {
      id: 'default',
      launchedAt: nowMs,
      createdAt: nowMs,
      updatedAt: nowMs,
    };
    state.companionLevelConfigs!.push(entry);
    try {
      persistState();
    } catch (error) {
      const idx = state.companionLevelConfigs!.lastIndexOf(entry);
      if (idx !== -1) state.companionLevelConfigs!.splice(idx, 1);
      throw error;
    }
    return nowMs;
  };

  /**
   * Lists all completed (ended) Asia/Riyadh weeks strictly after `launchedAt` up to `nowMs`,
   * ordered oldest -> newest. Never includes weeks ending on or before `launchedAt`.
   */
  const listPostLaunchCompletedWeeks = (nowMs = clock()): RiyadhWeekBounds[] => {
    ensureCollections();
    const launchCutoff = getLaunchCutoff();
    const weeks: RiyadhWeekBounds[] = [];
    if (launchCutoff > 0) {
      const firstWeek = riyadhWeekBounds(launchCutoff);
      for (let start = firstWeek.weekStartAt; start + WEEK_MS <= nowMs; start += WEEK_MS) {
        weeks.push(riyadhWeekBounds(start));
      }
      return weeks;
    }

    // Fallback when launchedAt is unset (0) in synthetic test fixtures:
    // anchor from earliest existing run (if any), otherwise only the immediately completed week.
    const endedRuns = state.companionSettlementRuns!.filter(r => r.weekEndAt <= nowMs);
    if (endedRuns.length > 0) {
      const earliestStart = endedRuns.reduce((min, r) => Math.min(min, r.weekStartAt), endedRuns[0].weekStartAt);
      for (let start = earliestStart; start + WEEK_MS <= nowMs; start += WEEK_MS) {
        weeks.push(riyadhWeekBounds(start));
      }
      return weeks;
    }
    const prev = previousRiyadhWeekBounds(nowMs);
    if (prev.weekEndAt <= nowMs) {
      return [prev];
    }
    return [];
  };

  /**
   * Lists ALL completed (ended) post-`launchedAt` weeks that are NOT `COMPLETED`
   * (whether `IN_PROGRESS`, `FAILED`, or having no run record at all), strictly oldest -> newest.
   */
  const listPendingSettlementWeeks = (nowMs = clock()): RiyadhWeekBounds[] => {
    ensureCollections();
    const launchCutoff = getLaunchCutoff();
    const completedKeys = new Set(
      state.companionSettlementRuns!
        .filter(r => r.status === 'COMPLETED')
        .map(r => r.weekKey),
    );
    const byKey = new Map<string, RiyadhWeekBounds>();
    for (const week of listPostLaunchCompletedWeeks(nowMs)) {
      if (!completedKeys.has(week.weekKey)) {
        byKey.set(week.weekKey, week);
      }
    }
    // Also include any incomplete run record (IN_PROGRESS / FAILED) for an ended post-launch week.
    for (const run of state.companionSettlementRuns!) {
      if (run.status === 'COMPLETED') continue;
      if (run.weekEndAt > nowMs) continue;
      if (launchCutoff > 0 && run.weekEndAt <= launchCutoff) continue;
      if (!byKey.has(run.weekKey)) {
        byKey.set(run.weekKey, {
          weekKey: run.weekKey,
          weekStartAt: run.weekStartAt,
          weekEndAt: run.weekEndAt,
        });
      }
    }
    return [...byKey.values()].sort((a, b) => a.weekStartAt - b.weekStartAt);
  };

  /** A stored error text: the kind of failure, cut short, with anything shaped like an e-mail address removed. */
  const safeError = (error: unknown): string => {
    const text = error instanceof Error ? `${error.name}: ${error.message}` : 'Settlement failed';
    return text.replace(/[^\s@:]+@[^\s@]+/g, '[address]').slice(0, 200);
  };
  const hasSettlement = (weekKey: string, companionId: string) =>
    state.companionLevelSettlements!.some(row => row.id === `cls:${weekKey}:${companionId}`);
  /** True while an earlier settled week still owes this companion: their later weeks wait for it. */
  const owesEarlierWeek = (companionId: string, weekStartAt: number) =>
    state.companionSettlementRuns!.some(row => row.weekStartAt < weekStartAt && row.failures?.some(failure => failure.companionId === companionId));

  type WeekRun = NonNullable<PersistedState['companionSettlementRuns']>[number];
  /** Everything one companion's week comes to, computed without changing anything. Throws when their data cannot be read. */
  const prepareCompanionWeek = (companion: CompanionEntity, bounds: RiyadhWeekBounds, nowMs: number) => {
    const settlementId = `cls:${bounds.weekKey}:${companion.id}`;
    const stats = computeWeeklyStatsForCompanion(companion, bounds);
    const existingIndex = state.companionLevels!.findIndex(row => row.companionId === companion.id);
    const existing = existingIndex >= 0 ? state.companionLevels![existingIndex] : undefined;
    const prevLevel: LevelId = existing ? clampLevelId(existing.level) : 1;
    const prevScore = existing ? Math.max(0, Math.floor(existing.score)) : 0;
    const prevWeeksWithoutOrder = existing?.weeksWithoutOrder ?? 0;
    const isPartialOnboardingWeek = !existing && (companion.firstApprovedAt ?? companion.createdAt) > bounds.weekStartAt;

    const computed = settleCompanionWeek(
      {
        isRanked: Boolean(existing),
        level: prevLevel,
        score: prevScore,
        justLeveledUpLastWeek: existing?.justLeveledUpThisWeek ?? false,
        weeksWithoutOrder: prevWeeksWithoutOrder,
        consecutiveL1Weeks: existing?.consecutiveL1Weeks ?? 0,
      },
      stats,
      { isPartialOnboardingWeek },
    );

    const breakdown = buildBreakdownSnapshot(
      computed.evaluation,
      computed.decayPoints,
      computed.penaltyPoints,
      computed.scoreDelta,
    );

    const nextLevelEntity: CompanionLevelEntity = {
      id: companion.id,
      companionId: companion.id,
      userId: companion.userId,
      level: computed.newLevel,
      score: computed.newScore,
      justLeveledUpThisWeek: computed.leveledUp,
      weeksWithoutOrder: computed.newWeeksWithoutOrder,
      consecutiveL1Weeks: computed.newConsecutiveL1Weeks,
      lastSettledWeekKey: bounds.weekKey,
      lastSettledAt: nowMs,
      latestBreakdown: breakdown,
      latestWeeklyStats: stats,
      createdAt: existing?.createdAt ?? nowMs,
      updatedAt: nowMs,
    };

    const settlementEntity: CompanionLevelSettlementEntity = {
      id: settlementId,
      weekKey: bounds.weekKey,
      weekStartAt: bounds.weekStartAt,
      weekEndAt: bounds.weekEndAt,
      companionId: companion.id,
      userId: companion.userId,
      previousLevel: prevLevel,
      previousScore: prevScore,
      newLevel: computed.newLevel,
      newScore: computed.newScore,
      leveledUp: computed.leveledUp,
      previousWeeksWithoutOrder: prevWeeksWithoutOrder,
      newWeeksWithoutOrder: computed.newWeeksWithoutOrder,
      breakdown,
      stats,
      settledAt: nowMs,
    };
    return { existing, existingIndex, nextLevelEntity, settlementEntity };
  };
  /**
   * Stores one companion's week together with its settlement record. A failed save undoes it and throws;
   * `failsWeek` also marks the week FAILED, which is right only while the week itself is being settled.
   */
  const commitCompanionWeek = (run: WeekRun, prepared: ReturnType<typeof prepareCompanionWeek>, failsWeek: boolean) => {
    const { existing, existingIndex, nextLevelEntity, settlementEntity } = prepared;
    const prevLevelSnapshot = existing ? structuredClone(existing) : undefined;
    const prevSettlementsLen = state.companionLevelSettlements!.length;
    const prevRunProcessed = run.processedCount;

    if (existingIndex >= 0) {
      state.companionLevels![existingIndex] = nextLevelEntity;
    } else {
      state.companionLevels!.push(nextLevelEntity);
    }
    state.companionLevelSettlements!.push(settlementEntity);
    run.processedCount = prevRunProcessed + 1;

    try {
      persistState();
    } catch (error) {
      // Roll back this companion's in-memory changes; previously committed companions stay settled.
      if (existingIndex >= 0 && prevLevelSnapshot) {
        state.companionLevels![existingIndex] = prevLevelSnapshot;
      } else if (existingIndex < 0) {
        state.companionLevels!.pop();
      }
      state.companionLevelSettlements!.length = prevSettlementsLen;
      run.processedCount = prevRunProcessed;
      if (failsWeek) run.status = 'FAILED';
      if (failsWeek) run.lastError = safeError(error);
      try {
        persistState();
      } catch {
        // Primary persistence failure is already being rethrown.
      }
      throw error;
    }
  };

  const markWeekFailed = (bounds: RiyadhWeekBounds, nowMs: number, error: unknown) => {
    let run = state.companionSettlementRuns!.find(row => row.weekKey === bounds.weekKey);
    if (!run) {
      run = { id: bounds.weekKey, weekKey: bounds.weekKey, weekStartAt: bounds.weekStartAt, weekEndAt: bounds.weekEndAt,
        status: 'FAILED', startedAt: nowMs, processedCount: 0, skippedCount: 0, totalCompanions: 0 };
      state.companionSettlementRuns!.push(run);
    }
    run.status = 'FAILED';
    run.lastError = safeError(error);
    try {
      persistState();
    } catch {
      // The first failure is the one reported.
    }
  };

  let settlementInProgress = false;

  /**
   * Idempotent, re-runnable, crash-resumable weekly settlement for one Asia/Riyadh week.
   *
   * Enforces strict chronological order: rejects if any earlier post-`launchedAt` completed week
   * is not `COMPLETED`, OR if any later week is already settled (`COMPLETED` / has settlements).
   *
   * Each companion is committed together with a deterministic settlement record
   * (`cls:<weekKey>:<companionId>`). Re-running after a partial crash skips already-settled
   * companions and finishes only the remaining ones, guaranteeing zero double-counting.
   */
  const runWeeklySettlement = (params?: { weekKey?: string; nowMs?: number }): WeeklySettlementSummary => {
    if (settlementInProgress) {
      throw new Error('SETTLEMENT_IN_PROGRESS: Another settlement run is already active');
    }
    settlementInProgress = true;
    let due: { bounds: RiyadhWeekBounds; nowMs: number } | null = null;
    try {
      ensureCollections();
      const nowMs = params?.nowMs ?? clock();
      const bounds = params?.weekKey
        ? riyadhWeekBoundsFromKey(params.weekKey)
        : previousRiyadhWeekBounds(nowMs);

      if (bounds.weekEndAt > nowMs) {
        throw new Error(`SETTLEMENT_WEEK_NOT_ENDED: ${bounds.weekKey} ends at ${bounds.weekEndAt}`);
      }

      const launchCutoff = getLaunchCutoff();
      if (launchCutoff > 0 && bounds.weekEndAt <= launchCutoff) {
        return {
          weekKey: bounds.weekKey,
          weekStartAt: bounds.weekStartAt,
          weekEndAt: bounds.weekEndAt,
          status: 'SKIPPED_PRE_LAUNCH',
          alreadyCompleted: false,
          processedCount: 0,
          skippedCount: 0,
          totalCompanions: 0,
        };
      }

      // Chronological guard 1: refuse settling an earlier week if ANY later week is already settled.
      const laterSettledRun = state.companionSettlementRuns!
        .filter(r => r.weekStartAt > bounds.weekStartAt && (r.status === 'COMPLETED' || r.processedCount > 0))
        .sort((a, b) => a.weekStartAt - b.weekStartAt)[0];
      const laterSettlementRow = state.companionLevelSettlements!
        .filter(s => s.weekStartAt > bounds.weekStartAt)
        .sort((a, b) => a.weekStartAt - b.weekStartAt)[0];
      if (laterSettledRun || laterSettlementRow) {
        const laterKey = laterSettledRun?.weekKey ?? laterSettlementRow!.weekKey;
        throw new Error(
          `SETTLEMENT_OUT_OF_ORDER_LATER_SETTLED: Cannot settle ${bounds.weekKey} because a later week (${laterKey}) is already settled`,
        );
      }

      // Chronological guard 2: refuse settling a week if ANY earlier post-launchedAt completed week is not COMPLETED.
      const earlierUnsettled = listPendingSettlementWeeks(nowMs).find(w => w.weekStartAt < bounds.weekStartAt);
      if (earlierUnsettled) {
        throw new Error(
          `SETTLEMENT_OUT_OF_ORDER_EARLIER_UNSETTLED: Cannot settle ${bounds.weekKey} before earlier unsettled week ${earlierUnsettled.weekKey} is completed`,
        );
      }

      // From here on the week is the next one due: whatever stops it is recorded on the week.
      due = { bounds, nowMs };
      const eligible = state.companions
        .filter(c => {
          if (c.status !== 'APPROVED') return false;
          const owner = state.users.find(u => u.id === c.userId);
          if (!owner) return false;
          if (owner.deletion && owner.deletion.requestedAt < bounds.weekEndAt) return false;
          const approvedAt = c.firstApprovedAt ?? c.createdAt;
          return approvedAt < bounds.weekEndAt;
        })
        .sort((a, b) => a.id.localeCompare(b.id));

      let run = state.companionSettlementRuns!.find(r => r.weekKey === bounds.weekKey);
      const alreadySettledIds = new Set(
        state.companionLevelSettlements!
          .filter(s => s.weekKey === bounds.weekKey)
          .map(s => s.companionId),
      );
      const pending = eligible.filter(c => !alreadySettledIds.has(c.id));

      if (run?.status === 'COMPLETED' && pending.length === 0) {
        return {
          weekKey: bounds.weekKey,
          weekStartAt: bounds.weekStartAt,
          weekEndAt: bounds.weekEndAt,
          status: 'COMPLETED',
          alreadyCompleted: true,
          processedCount: 0,
          skippedCount: eligible.length,
          totalCompanions: eligible.length,
        };
      }

      if (!run) {
        run = {
          id: bounds.weekKey,
          weekKey: bounds.weekKey,
          weekStartAt: bounds.weekStartAt,
          weekEndAt: bounds.weekEndAt,
          status: 'IN_PROGRESS',
          startedAt: nowMs,
          processedCount: 0,
          skippedCount: eligible.length - pending.length,
          totalCompanions: eligible.length,
        };
        state.companionSettlementRuns!.push(run);
      } else {
        run.status = 'IN_PROGRESS';
        run.totalCompanions = eligible.length;
        run.skippedCount = eligible.length - pending.length;
        delete run.lastError;
      }

      let processedCount = 0;
      const skippedCount = eligible.length - pending.length;
      const failures: NonNullable<WeekRun['failures']> = [];

      persistState();
      for (const companion of eligible) {
        if (hasSettlement(bounds.weekKey, companion.id)) continue;
        // A companion who still owes an earlier week waits here too: their weeks are settled in order.
        if (owesEarlierWeek(companion.id, bounds.weekStartAt)) {
          failures.push({ companionId: companion.id, error: 'EARLIER_WEEK_PENDING', failedAt: nowMs });
          continue;
        }
        let prepared: ReturnType<typeof prepareCompanionWeek>;
        try {
          prepared = prepareCompanionWeek(companion, bounds, nowMs);
        } catch (error) {
          // One companion's unreadable data does not hold up everyone else's week.
          failures.push({ companionId: companion.id, error: safeError(error), failedAt: nowMs });
          continue;
        }
        commitCompanionWeek(run, prepared, true);
        processedCount += 1;
      }

      run.status = 'COMPLETED';
      run.completedAt = nowMs;
      run.skippedCount = skippedCount;
      run.totalCompanions = eligible.length;
      delete run.lastError;
      if (failures.length > 0) run.failures = failures; else delete run.failures;
      persistState();

      return {
        weekKey: bounds.weekKey,
        weekStartAt: bounds.weekStartAt,
        weekEndAt: bounds.weekEndAt,
        status: 'COMPLETED',
        alreadyCompleted: false,
        processedCount,
        skippedCount,
        totalCompanions: eligible.length,
        ...(failures.length > 0 ? { failedCompanions: failures.length } : {}),
      };
    } catch (error) {
      // Whatever stopped the week, it is marked FAILED with the reason, so it is visible and retried.
      if (due) markWeekFailed(due.bounds, due.nowMs, error);
      throw error;
    } finally {
      settlementInProgress = false;
    }
  };

  /**
   * Settles the weeks that settled weeks still owe to single companions, oldest week first, so a
   * companion's own weeks stay in order. A companion whose data still fails stays on the list.
   */
  const retryPendingCompanions = (nowMs = clock()): number => {
    if (settlementInProgress) {
      throw new Error('SETTLEMENT_IN_PROGRESS: Another settlement run is already active');
    }
    settlementInProgress = true;
    try {
      ensureCollections();
      let settled = 0;
      const owing = state.companionSettlementRuns!
        .filter(row => row.status === 'COMPLETED' && (row.failures?.length ?? 0) > 0)
        .sort((a, b) => a.weekStartAt - b.weekStartAt);
      for (const run of owing) {
        const bounds: RiyadhWeekBounds = { weekKey: run.weekKey, weekStartAt: run.weekStartAt, weekEndAt: run.weekEndAt };
        const kept: NonNullable<WeekRun['failures']> = [];
        const queue = [...run.failures!];
        try {
          while (queue.length > 0) {
            const failure = queue[0];
            const companion = state.companions.find(row => row.id === failure.companionId);
            const owner = companion && state.users.find(row => row.id === companion.userId);
            // Settled meanwhile, or the companion is gone: nothing is owed any more.
            if (!companion || !owner || hasSettlement(run.weekKey, companion.id)) { queue.shift(); continue; }
            if (owesEarlierWeek(companion.id, run.weekStartAt)) {
              kept.push({ companionId: companion.id, error: 'EARLIER_WEEK_PENDING', failedAt: failure.failedAt });
              queue.shift();
              continue;
            }
            // Never behind a later week of the same companion; the wait above keeps this from happening.
            if (state.companionLevelSettlements!.some(row => row.companionId === companion.id && row.weekStartAt > run.weekStartAt)) {
              kept.push({ companionId: companion.id, error: 'LATER_WEEK_ALREADY_SETTLED', failedAt: failure.failedAt });
              queue.shift();
              continue;
            }
            let prepared: ReturnType<typeof prepareCompanionWeek>;
            try {
              prepared = prepareCompanionWeek(companion, bounds, nowMs);
            } catch (error) {
              kept.push({ companionId: companion.id, error: safeError(error), failedAt: nowMs });
              queue.shift();
              continue;
            }
            // A failed save throws here and leaves this entry, and the ones after it, on the list.
            commitCompanionWeek(run, prepared, false);
            queue.shift();
            settled += 1;
          }
        } finally {
          const left = [...kept, ...queue];
          if (left.length > 0) run.failures = left; else delete run.failures;
        }
        persistState();
      }
      return settled;
    } finally {
      settlementInProgress = false;
    }
  };

  /** Settlement at a glance, for the admin dashboard. */
  const getSettlementStatus = (nowMs = clock()): SettlementStatus => {
    ensureCollections();
    const runs = state.companionSettlementRuns!;
    const last = runs.filter(row => row.status === 'COMPLETED').sort((a, b) => b.weekStartAt - a.weekStartAt)[0];
    const pending = listPendingSettlementWeeks(nowMs);
    return {
      lastCompletedWeekKey: last?.weekKey ?? null,
      lastCompletedAt: last?.completedAt ?? null,
      failedWeeks: pending.flatMap(week => {
        const run = runs.find(row => row.weekKey === week.weekKey);
        return run?.status === 'FAILED' ? [{ weekKey: week.weekKey, lastError: run.lastError ?? null }] : [];
      }),
      pendingWeeks: pending.map(week => week.weekKey),
      pendingCompanions: runs.reduce((total, row) => total + (row.status === 'COMPLETED' ? row.failures?.length ?? 0 : 0), 0),
      nextSettlementAt: nextSettlementTimestamp(nowMs),
    };
  };

  /**
   * Catches up ALL completed (ended) post-`launchedAt` weeks that are not `COMPLETED`
   * (whether `IN_PROGRESS`, `FAILED`, or missing a run record completely), strictly oldest -> newest.
   * Stops immediately on error so a later week is never settled before an earlier week completes.
   */
  const catchUpSettlements = (nowMs = clock()): WeeklySettlementSummary[] => {
    const pendingWeeks = listPendingSettlementWeeks(nowMs);
    const results: WeeklySettlementSummary[] = [];
    for (const week of pendingWeeks) {
      results.push(runWeeklySettlement({ weekKey: week.weekKey, nowMs }));
    }
    // Then the single companions that settled weeks still owe.
    retryPendingCompanions(nowMs);
    return results;
  };

  /** Backward-compatible alias for `catchUpSettlements`. */
  const resumeIncompleteSettlements = (nowMs = clock()): WeeklySettlementSummary[] => {
    return catchUpSettlements(nowMs);
  };

  const setGreetingCountProvider = (provider: GreetingCountProvider) => {
    greetingProvider = provider;
  };

  return {
    recordCompanionLoginDay,
    computeWeeklyStatsForCompanion,
    getExposureForCompanion,
    getCurrentWeekEstimate,
    getMyLevelSummary,
    getMyTaskProgress,
    getMyBreakdown,
    ensureLaunchConfig,
    listPostLaunchCompletedWeeks,
    listPendingSettlementWeeks,
    runWeeklySettlement,
    retryPendingCompanions,
    getSettlementStatus,
    catchUpSettlements,
    resumeIncompleteSettlements,
    setGreetingCountProvider,
    getLaunchCutoff,
    getExposureMultipliers,
  };
}

export type CompanionLevelService = ReturnType<typeof createCompanionLevelService>;
