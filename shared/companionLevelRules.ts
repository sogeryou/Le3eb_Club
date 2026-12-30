/**
 * Single source of truth for Companion Level & Task Center rules.
 *
 * Shared between backend settlement/ranking/APIs and frontend Level/Task pages.
 * Product invariants (owner-confirmed):
 * - No money movement: levels affect recommendation exposure only (no coin/diamond bonus, no unit price cap).
 * - Gift income does NOT count toward points.
 * - Refunded/cancelled orders do NOT count toward points.
 * - Deleted posts do NOT deduct points retroactively.
 * - Consecutive-low-level suspension is deferred (disabled).
 * - Weekly settlement runs every Monday in Asia/Riyadh (UTC+3, no DST).
 */

export type LevelId = 1 | 2 | 3 | 4 | 5 | 6;
export type RankingPoolKey = 'FEATURED' | 'NORMAL' | 'NEWCOMER' | 'SUBGAME';
export type TaskTab = 'ACTIVITY' | 'SERVICE';
export type TaskId =
  | 'login'
  | 'post'
  | 'greet'
  | 'reply'
  | 'accept'
  | 'new_users'
  | 'repeat_users'
  | 'rating'
  | 'revenue';

export const COMPANION_LEVEL_TIMEZONE = 'Asia/Riyadh' as const;
export const RIYADH_UTC_OFFSET_MS = 3 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const WEEK_MS = 7 * DAY_MS;
export const FIVE_MINUTES_MS = 5 * 60 * 1000;

export const SETTLEMENT_SCHEDULE = Object.freeze({
  timezone: COMPANION_LEVEL_TIMEZONE,
  weekday: 1, // Monday (cron 1 = Monday)
  hour: 4, // 04:00 Asia/Riyadh
  minute: 0,
  cronExpression: '0 4 * * 1',
});

export const COMPANION_LEVEL_FLAGS = Object.freeze({
  giftIncomeCountsForPoints: false,
  levelAffectsPrice: false,
  levelGrantsMonetaryBonus: false,
  consecutiveL1SuspensionEnabled: false,
  buyersCanSeeCompanionLevel: false,
  historicalBackfillEnabled: false,
});

export interface CompanionLevelTierRule {
  level: LevelId;
  label: string;
  name: string;
  nameAr: string;
  scoreMin: number;
  /** Inclusive upper bound; null for the top tier (L6). */
  scoreMax: number | null;
  decayPct: number;
  /** Default exposure weight multiplier; configurable and always >= 1.0 so settled L1 never drops below baseline. */
  exposureMultiplier: number;
  rankingPool: Exclude<RankingPoolKey, 'SUBGAME'>;
}

export const COMPANION_LEVEL_TIERS: ReadonlyArray<CompanionLevelTierRule> = Object.freeze([
  Object.freeze({ level: 1, label: 'L1', name: 'Bronze', nameAr: 'برونزي', scoreMin: 0, scoreMax: 99, decayPct: 0.02, exposureMultiplier: 1.0, rankingPool: 'NEWCOMER' }),
  Object.freeze({ level: 2, label: 'L2', name: 'Silver', nameAr: 'فضي', scoreMin: 100, scoreMax: 299, decayPct: 0.04, exposureMultiplier: 1.05, rankingPool: 'NORMAL' }),
  Object.freeze({ level: 3, label: 'L3', name: 'Gold', nameAr: 'ذهبي', scoreMin: 300, scoreMax: 699, decayPct: 0.05, exposureMultiplier: 1.1, rankingPool: 'NORMAL' }),
  Object.freeze({ level: 4, label: 'L4', name: 'Platinum', nameAr: 'بلاتيني', scoreMin: 700, scoreMax: 1499, decayPct: 0.06, exposureMultiplier: 1.15, rankingPool: 'NORMAL' }),
  Object.freeze({ level: 5, label: 'L5', name: 'Diamond', nameAr: 'ماسي', scoreMin: 1500, scoreMax: 2999, decayPct: 0.07, exposureMultiplier: 1.25, rankingPool: 'FEATURED' }),
  Object.freeze({ level: 6, label: 'L6', name: 'Legend', nameAr: 'أسطوري', scoreMin: 3000, scoreMax: null, decayPct: 0.08, exposureMultiplier: 1.35, rankingPool: 'FEATURED' }),
]);

/** Fair default exposure for companions with no settled weekly level record yet. */
export const UNRANKED_EXPOSURE_DEFAULT = Object.freeze({
  pool: 'NORMAL' as const,
  multiplier: 1.0,
});

/** Pool caps preserved from exposure ranking; level only adjusts order and never starves exposure. */
export const EXPOSURE_POOL_CAPS = Object.freeze({
  FEATURED: 8,
  NORMAL: 15,
  NEWCOMER: 3,
});

export const EXPOSURE_POOL_SHARES = Object.freeze({
  FEATURED: 0.35,
  NORMAL: 0.45,
  NEWCOMER: 0.20,
});

export interface ScoreTierThreshold {
  min: number;
  pts: number;
}

export const RATE_METRIC_TIERS: ReadonlyArray<ScoreTierThreshold> = Object.freeze([
  Object.freeze({ min: 0.9, pts: 35 }),
  Object.freeze({ min: 0.75, pts: 20 }),
  Object.freeze({ min: 0.6, pts: 5 }),
]);

export const RATING_STAR_TIERS: ReadonlyArray<ScoreTierThreshold> = Object.freeze([
  Object.freeze({ min: 150, pts: 50 }),
  Object.freeze({ min: 100, pts: 30 }),
  Object.freeze({ min: 50, pts: 10 }),
  Object.freeze({ min: 20, pts: 5 }),
]);

export const ACTIVITY_WEEKLY_CAP_PTS = 150;

export const INACTIVITY_PENALTY_RULES = Object.freeze({
  pointsPerWeek: 50,
  maxWeeks: 4,
  maxPointsPerWeek: 200,
  tiers: Object.freeze([
    Object.freeze({ weeks: 1, penalty: 50 }),
    Object.freeze({ weeks: 2, penalty: 100 }),
    Object.freeze({ weeks: 3, penalty: 150 }),
    Object.freeze({ weeks: 4, penalty: 200 }),
  ]),
});

export interface CompanionTaskRule {
  id: TaskId;
  tab: TaskTab;
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  unit: 'days' | 'users' | '%' | 'stars' | 'diamonds';
  unitAr: string;
  /** Maximum points earnable per week; null = uncapped (Total Revenue). */
  capPts: number | null;
  /** Target value for completion (e.g. 5 days, 90%, 150 stars); null = uncapped. */
  targetValue: number | null;
  pointsPerUnit?: number;
  diamondsPerPoint?: number;
  windowMs?: number;
  tiers?: ReadonlyArray<ScoreTierThreshold>;
}

export const COMPANION_TASK_RULES: ReadonlyArray<CompanionTaskRule> = Object.freeze([
  // Activity Tasks (cap sum = 15 + 15 + 50 + 35 + 35 = 150 pts)
  Object.freeze({
    id: 'login',
    tab: 'ACTIVITY',
    name: 'Daily Login',
    nameAr: 'تسجيل الدخول اليومي',
    description: '+3 pts/day',
    descriptionAr: '+3 نقاط/يوم',
    unit: 'days',
    unitAr: 'أيام',
    pointsPerUnit: 3,
    targetValue: 5,
    capPts: 15,
  }),
  Object.freeze({
    id: 'post',
    tab: 'ACTIVITY',
    name: 'Daily Post',
    nameAr: 'منشور يومي',
    description: '+5 pts/day',
    descriptionAr: '+5 نقاط/يوم',
    unit: 'days',
    unitAr: 'أيام',
    pointsPerUnit: 5,
    targetValue: 3,
    capPts: 15,
  }),
  Object.freeze({
    id: 'greet',
    tab: 'ACTIVITY',
    name: 'Greet New Users',
    nameAr: 'رحّب بالمستخدمين الجدد',
    description: '+5 pts/reply',
    descriptionAr: '+5 نقاط/رد',
    unit: 'users',
    unitAr: 'مستخدمين',
    pointsPerUnit: 5,
    targetValue: 10,
    capPts: 50,
  }),
  Object.freeze({
    id: 'reply',
    tab: 'ACTIVITY',
    name: 'Reply Rate (5min)',
    nameAr: 'معدل الرد (5 دقائق)',
    description: '≥90%=35pts',
    descriptionAr: '≥90% = 35 نقطة',
    unit: '%',
    unitAr: '%',
    targetValue: 90,
    capPts: 35,
    windowMs: FIVE_MINUTES_MS,
    tiers: RATE_METRIC_TIERS,
  }),
  Object.freeze({
    id: 'accept',
    tab: 'ACTIVITY',
    name: 'Acceptance Rate (5min)',
    nameAr: 'معدل القبول (5 دقائق)',
    description: '≥90%=35pts',
    descriptionAr: '≥90% = 35 نقطة',
    unit: '%',
    unitAr: '%',
    targetValue: 90,
    capPts: 35,
    windowMs: FIVE_MINUTES_MS,
    tiers: RATE_METRIC_TIERS,
  }),
  // Service Tasks (per-task caps, Total Revenue uncapped; Gift Revenue excluded by owner decision)
  Object.freeze({
    id: 'new_users',
    tab: 'SERVICE',
    name: 'New Users Served',
    nameAr: 'مستخدمون جدد تمت خدمتهم',
    description: '+10 pts/user',
    descriptionAr: '+10 نقاط/مستخدم',
    unit: 'users',
    unitAr: 'مستخدمين',
    pointsPerUnit: 10,
    targetValue: 10,
    capPts: 100,
  }),
  Object.freeze({
    id: 'repeat_users',
    tab: 'SERVICE',
    name: 'Repeat Users Served',
    nameAr: 'عملاء متكررون تمت خدمتهم',
    description: '+5 pts/user',
    descriptionAr: '+5 نقاط/مستخدم',
    unit: 'users',
    unitAr: 'مستخدمين',
    pointsPerUnit: 5,
    targetValue: 20,
    capPts: 100,
  }),
  Object.freeze({
    id: 'rating',
    tab: 'SERVICE',
    name: 'Weekly Rating Stars',
    nameAr: 'نجوم التقييم الأسبوعية',
    description: '≥150=50pts',
    descriptionAr: '≥150 = 50 نقطة',
    unit: 'stars',
    unitAr: 'نجوم',
    targetValue: 150,
    capPts: 50,
    tiers: RATING_STAR_TIERS,
  }),
  Object.freeze({
    id: 'revenue',
    tab: 'SERVICE',
    name: 'Total Revenue',
    nameAr: 'إجمالي الإيرادات',
    description: '+1 pt/20 diamonds',
    descriptionAr: '+1 نقطة/20 ماسة',
    unit: 'diamonds',
    unitAr: 'ماسات',
    diamondsPerPoint: 20,
    targetValue: null,
    capPts: null,
  }),
]);

export function levelFromScore(score: number): LevelId {
  const safe = Number.isFinite(score) ? Math.max(0, score) : 0;
  for (const tier of COMPANION_LEVEL_TIERS) {
    const upper = tier.scoreMax ?? Number.POSITIVE_INFINITY;
    if (safe >= tier.scoreMin && safe <= upper) return tier.level;
  }
  return 1;
}

export function tierOf(level: LevelId): CompanionLevelTierRule {
  const found = COMPANION_LEVEL_TIERS.find(t => t.level === level);
  if (!found) throw new Error(`Unknown companion level: ${String(level)}`);
  return found;
}

export function nextTierOf(level: LevelId): CompanionLevelTierRule | null {
  return COMPANION_LEVEL_TIERS.find(t => t.level === level + 1) ?? null;
}

export function resolveExposureProfile(
  level: LevelId | null | undefined,
  multiplierOverrides?: Partial<Record<LevelId, number>>,
): { pool: Exclude<RankingPoolKey, 'SUBGAME'>; multiplier: number; isUnrankedDefault: boolean } {
  if (level === null || level === undefined) {
    return {
      pool: UNRANKED_EXPOSURE_DEFAULT.pool,
      multiplier: UNRANKED_EXPOSURE_DEFAULT.multiplier,
      isUnrankedDefault: true,
    };
  }
  const tier = tierOf(level);
  const override = multiplierOverrides?.[level];
  const multiplier = typeof override === 'number' && Number.isFinite(override) && override > 0
    ? override
    : tier.exposureMultiplier;
  return {
    pool: tier.rankingPool,
    multiplier,
    isUnrankedDefault: false,
  };
}

/** Calendar day (YYYY-MM-DD) in Asia/Riyadh (UTC+3 year-round, no DST). */
export function riyadhCalendarDay(timestampMs: number): string {
  return new Date(timestampMs + RIYADH_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC epoch ms for midnight 00:00:00.000 Asia/Riyadh on the given YYYY-MM-DD date. */
export function riyadhDayStartMs(day: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) throw new Error(`Invalid Riyadh calendar day: ${day}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  const utcMidnight = Date.UTC(year, month - 1, date);
  const verify = new Date(utcMidnight).toISOString().slice(0, 10);
  if (verify !== day) throw new Error(`Invalid Riyadh calendar day: ${day}`);
  return utcMidnight - RIYADH_UTC_OFFSET_MS;
}

export interface RiyadhWeekBounds {
  /** Monday YYYY-MM-DD in Asia/Riyadh that begins this week. */
  weekKey: string;
  /** Inclusive Monday 00:00:00.000 Asia/Riyadh in UTC epoch ms. */
  weekStartAt: number;
  /** Exclusive next Monday 00:00:00.000 Asia/Riyadh in UTC epoch ms. */
  weekEndAt: number;
}

/** Returns the Mon 00:00 – next Mon 00:00 Asia/Riyadh week containing `timestampMs`. */
export function riyadhWeekBounds(timestampMs: number): RiyadhWeekBounds {
  const shifted = new Date(timestampMs + RIYADH_UTC_OFFSET_MS);
  const utcDay = shifted.getUTCDay(); // 0=Sun, 1=Mon ... 6=Sat
  const daysSinceMonday = (utcDay + 6) % 7;
  const mondayShiftedMs = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() - daysSinceMonday,
  );
  const weekStartAt = mondayShiftedMs - RIYADH_UTC_OFFSET_MS;
  const weekEndAt = weekStartAt + WEEK_MS;
  const weekKey = new Date(mondayShiftedMs).toISOString().slice(0, 10);
  return { weekKey, weekStartAt, weekEndAt };
}

/** Returns the immediately completed Mon–Sun Asia/Riyadh week preceding `nowMs`. */
export function previousRiyadhWeekBounds(nowMs: number): RiyadhWeekBounds {
  const current = riyadhWeekBounds(nowMs);
  return riyadhWeekBounds(current.weekStartAt - 1);
}

/** Parses and validates a Monday YYYY-MM-DD weekKey in Asia/Riyadh. */
export function riyadhWeekBoundsFromKey(weekKey: string): RiyadhWeekBounds {
  const startAt = riyadhDayStartMs(weekKey);
  const bounds = riyadhWeekBounds(startAt);
  if (bounds.weekKey !== weekKey) {
    throw new Error(`weekKey must be a Monday in Asia/Riyadh: ${weekKey}`);
  }
  return bounds;
}

/** Returns the next Monday settlement timestamp in UTC epoch ms after `nowMs`. */
export function nextSettlementTimestamp(
  nowMs: number,
  hourRiyadh = SETTLEMENT_SCHEDULE.hour,
  minute = SETTLEMENT_SCHEDULE.minute,
): number {
  const current = riyadhWeekBounds(nowMs);
  const offsetMs = (hourRiyadh * 60 + minute) * 60 * 1000;
  const thisMondaySettlement = current.weekStartAt + offsetMs;
  if (nowMs < thisMondaySettlement) return thisMondaySettlement;
  return current.weekEndAt + offsetMs;
}

export interface CompanionWeeklyStatsInput {
  loginDays: number;
  postDays: number;
  greetingsReplied: number;
  replyTimelyCount: number;
  replyTotalCount: number;
  acceptTimelyCount: number;
  acceptTotalCount: number;
  newUsersServed: number;
  repeatUsersServed: number;
  totalStars: number;
  qualifyingOrderDiamonds: number;
  qualifyingOrderCount: number;
}

export interface CompanionTaskPointsMap {
  login: number;
  post: number;
  greet: number;
  reply: number;
  accept: number;
  newUsers: number;
  repeatUsers: number;
  rating: number;
  revenue: number;
}

export interface CompanionTaskProgressItem {
  id: TaskId;
  tab: TaskTab;
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  unit: CompanionTaskRule['unit'];
  unitAr: string;
  earnedPts: number;
  capPts: number | null;
  currentValue: number;
  targetValue: number | null;
  status: 'COMPLETED' | 'IN_PROGRESS';
  rate?: number | null;
  numerator?: number;
  denominator?: number;
}

export interface CompanionTaskEvaluation {
  tasks: CompanionTaskProgressItem[];
  activityTasks: CompanionTaskProgressItem[];
  serviceTasks: CompanionTaskProgressItem[];
  taskPoints: CompanionTaskPointsMap;
  activityPoints: number;
  activityCap: number;
  activityCapRemaining: number;
  servicePoints: number;
  totalEarned: number;
  responseRate: number | null;
  acceptanceRate: number | null;
}

export function evaluateRateTierPoints(rate: number | null, totalCount: number): number {
  if (totalCount <= 0 || rate === null || !Number.isFinite(rate)) return 0;
  for (const tier of RATE_METRIC_TIERS) {
    if (rate >= tier.min) return tier.pts;
  }
  return 0;
}

export function evaluateRatingStarPoints(totalStars: number): number {
  const safe = Number.isFinite(totalStars) ? Math.max(0, Math.floor(totalStars)) : 0;
  for (const tier of RATING_STAR_TIERS) {
    if (safe >= tier.min) return tier.pts;
  }
  return 0;
}

function nonNegInt(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function nonNegNum(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function evaluateWeeklyTasks(stats: CompanionWeeklyStatsInput): CompanionTaskEvaluation {
  const loginDays = nonNegInt(stats.loginDays);
  const postDays = nonNegInt(stats.postDays);
  const greetingsReplied = nonNegInt(stats.greetingsReplied);
  const replyTotalCount = nonNegInt(stats.replyTotalCount);
  const replyTimelyCount = Math.min(replyTotalCount, nonNegInt(stats.replyTimelyCount));
  const responseRate = replyTotalCount > 0 ? replyTimelyCount / replyTotalCount : null;

  const acceptTotalCount = nonNegInt(stats.acceptTotalCount);
  const acceptTimelyCount = Math.min(acceptTotalCount, nonNegInt(stats.acceptTimelyCount));
  const acceptanceRate = acceptTotalCount > 0 ? acceptTimelyCount / acceptTotalCount : null;

  const newUsersServed = nonNegInt(stats.newUsersServed);
  const repeatUsersServed = nonNegInt(stats.repeatUsersServed);
  const totalStars = nonNegInt(stats.totalStars);
  const qualifyingOrderDiamonds = nonNegNum(stats.qualifyingOrderDiamonds);

  const loginPts = Math.min(15, loginDays * 3);
  const postPts = Math.min(15, postDays * 5);
  const greetPts = Math.min(50, greetingsReplied * 5);
  const replyPts = evaluateRateTierPoints(responseRate, replyTotalCount);
  const acceptPts = evaluateRateTierPoints(acceptanceRate, acceptTotalCount);

  const newUsersPts = Math.min(100, newUsersServed * 10);
  const repeatUsersPts = Math.min(100, repeatUsersServed * 5);
  const ratingPts = evaluateRatingStarPoints(totalStars);
  const revenuePts = Math.floor(qualifyingOrderDiamonds / 20);

  const taskPoints: CompanionTaskPointsMap = {
    login: loginPts,
    post: postPts,
    greet: greetPts,
    reply: replyPts,
    accept: acceptPts,
    newUsers: newUsersPts,
    repeatUsers: repeatUsersPts,
    rating: ratingPts,
    revenue: revenuePts,
  };

  const ruleById = new Map(COMPANION_TASK_RULES.map(rule => [rule.id, rule]));
  const mk = (
    id: TaskId,
    earnedPts: number,
    currentValue: number,
    completed: boolean,
    extra?: { rate?: number | null; numerator?: number; denominator?: number },
  ): CompanionTaskProgressItem => {
    const rule = ruleById.get(id)!;
    return {
      id: rule.id,
      tab: rule.tab,
      name: rule.name,
      nameAr: rule.nameAr,
      description: rule.description,
      descriptionAr: rule.descriptionAr,
      unit: rule.unit,
      unitAr: rule.unitAr,
      earnedPts,
      capPts: rule.capPts,
      currentValue,
      targetValue: rule.targetValue,
      status: completed ? 'COMPLETED' : 'IN_PROGRESS',
      ...(extra ?? {}),
    };
  };

  const tasks: CompanionTaskProgressItem[] = [
    mk('login', loginPts, loginDays, loginDays >= 5),
    mk('post', postPts, postDays, postDays >= 3),
    mk('greet', greetPts, greetingsReplied, greetingsReplied >= 10),
    mk('reply', replyPts, responseRate === null ? 0 : Math.round(responseRate * 100), responseRate !== null && responseRate >= 0.9, {
      rate: responseRate,
      numerator: replyTimelyCount,
      denominator: replyTotalCount,
    }),
    mk('accept', acceptPts, acceptanceRate === null ? 0 : Math.round(acceptanceRate * 100), acceptanceRate !== null && acceptanceRate >= 0.9, {
      rate: acceptanceRate,
      numerator: acceptTimelyCount,
      denominator: acceptTotalCount,
    }),
    mk('new_users', newUsersPts, newUsersServed, newUsersServed >= 10),
    mk('repeat_users', repeatUsersPts, repeatUsersServed, repeatUsersServed >= 20),
    mk('rating', ratingPts, totalStars, totalStars >= 150),
    mk('revenue', revenuePts, qualifyingOrderDiamonds, false),
  ];

  const activityTasks = tasks.filter(t => t.tab === 'ACTIVITY');
  const serviceTasks = tasks.filter(t => t.tab === 'SERVICE');
  const rawActivity = loginPts + postPts + greetPts + replyPts + acceptPts;
  const activityPoints = Math.min(ACTIVITY_WEEKLY_CAP_PTS, rawActivity);
  const servicePoints = newUsersPts + repeatUsersPts + ratingPts + revenuePts;

  return {
    tasks,
    activityTasks,
    serviceTasks,
    taskPoints,
    activityPoints,
    activityCap: ACTIVITY_WEEKLY_CAP_PTS,
    activityCapRemaining: Math.max(0, ACTIVITY_WEEKLY_CAP_PTS - activityPoints),
    servicePoints,
    totalEarned: activityPoints + servicePoints,
    responseRate,
    acceptanceRate,
  };
}

export function computeWeeklyDecay(prevLevel: LevelId, prevScore: number, justLeveledUpLastWeek: boolean): number {
  if (justLeveledUpLastWeek || !Number.isFinite(prevScore) || prevScore <= 0) return 0;
  return Math.floor(prevScore * tierOf(prevLevel).decayPct);
}

export function computeInactivityPenalty(weeksWithoutOrder: number): number {
  const safe = nonNegInt(weeksWithoutOrder);
  if (safe <= 0) return 0;
  return Math.min(INACTIVITY_PENALTY_RULES.maxPointsPerWeek, safe * INACTIVITY_PENALTY_RULES.pointsPerWeek);
}

export interface CompanionSettlementPrevState {
  isRanked: boolean;
  level: LevelId;
  score: number;
  justLeveledUpLastWeek: boolean;
  weeksWithoutOrder: number;
  consecutiveL1Weeks: number;
}

export interface CompanionSettlementResult {
  evaluation: CompanionTaskEvaluation;
  decayPoints: number;
  penaltyPoints: number;
  scoreDelta: number;
  newScore: number;
  newLevel: LevelId;
  leveledUp: boolean;
  newWeeksWithoutOrder: number;
  newConsecutiveL1Weeks: number;
  /** Suspension is deferred per owner decision — always false. */
  suspended: false;
  /** Leveling never grants diamonds or coins — always 0. */
  weeklyBonusDiamonds: 0;
}

export function settleCompanionWeek(
  prev: CompanionSettlementPrevState,
  stats: CompanionWeeklyStatsInput,
  options?: { isPartialOnboardingWeek?: boolean },
): CompanionSettlementResult {
  const evaluation = evaluateWeeklyTasks(stats);
  const prevScore = Math.max(0, Math.floor(Number.isFinite(prev.score) ? prev.score : 0));
  const decayPoints = prev.isRanked ? computeWeeklyDecay(prev.level, prevScore, prev.justLeveledUpLastWeek) : 0;

  const hasOrderIncome = nonNegNum(stats.qualifyingOrderDiamonds) > 0 || nonNegInt(stats.qualifyingOrderCount) > 0;
  let newWeeksWithoutOrder: number;
  if (hasOrderIncome) {
    newWeeksWithoutOrder = 0;
  } else if (options?.isPartialOnboardingWeek) {
    newWeeksWithoutOrder = nonNegInt(prev.weeksWithoutOrder);
  } else {
    newWeeksWithoutOrder = nonNegInt(prev.weeksWithoutOrder) + 1;
  }

  // No inactivity penalty during a partial onboarding week, or when the companion has no orders and 0 prior score with no earned points.
  const penaltyPoints = hasOrderIncome || options?.isPartialOnboardingWeek
    ? 0
    : computeInactivityPenalty(newWeeksWithoutOrder);

  const rawNewScore = prevScore + evaluation.totalEarned - decayPoints - penaltyPoints;
  const newScore = Math.max(0, Math.floor(rawNewScore));
  const scoreDelta = newScore - prevScore;
  const newLevel = levelFromScore(newScore);
  const leveledUp = newLevel > prev.level;
  const newConsecutiveL1Weeks = newLevel === 1 ? nonNegInt(prev.consecutiveL1Weeks) + 1 : 0;

  return {
    evaluation,
    decayPoints,
    penaltyPoints,
    scoreDelta,
    newScore,
    newLevel,
    leveledUp,
    newWeeksWithoutOrder,
    newConsecutiveL1Weeks,
    suspended: false,
    weeklyBonusDiamonds: 0,
  };
}

export function validateCompanionLevelRules(): void {
  if (COMPANION_LEVEL_TIERS.length !== 6) {
    throw new Error('Expected exactly 6 companion level tiers');
  }
  for (let i = 0; i < COMPANION_LEVEL_TIERS.length; i++) {
    const tier = COMPANION_LEVEL_TIERS[i];
    if (tier.level !== i + 1) throw new Error(`Tier order mismatch at index ${i}`);
    if (tier.decayPct < 0 || tier.decayPct >= 1) throw new Error(`Invalid decayPct for L${tier.level}`);
    if (tier.exposureMultiplier < 1.0) throw new Error(`Exposure multiplier for L${tier.level} must be >= 1.0`);
    if (i > 0) {
      const prev = COMPANION_LEVEL_TIERS[i - 1];
      if (prev.scoreMax === null || tier.scoreMin !== prev.scoreMax + 1) {
        throw new Error(`Score gap before L${tier.level}`);
      }
      if (tier.exposureMultiplier < prev.exposureMultiplier) {
        throw new Error(`Exposure multiplier regressed at L${tier.level}`);
      }
    }
    if (i === COMPANION_LEVEL_TIERS.length - 1 && tier.scoreMax !== null) {
      throw new Error('Top level tier must have null (unbounded) scoreMax');
    }
  }
  const activityCapSum = COMPANION_TASK_RULES
    .filter(t => t.tab === 'ACTIVITY')
    .reduce((sum, t) => sum + (t.capPts ?? 0), 0);
  if (activityCapSum !== ACTIVITY_WEEKLY_CAP_PTS) {
    throw new Error(`Activity task cap sum (${activityCapSum}) must equal ACTIVITY_WEEKLY_CAP_PTS (${ACTIVITY_WEEKLY_CAP_PTS})`);
  }
  if (COMPANION_LEVEL_FLAGS.giftIncomeCountsForPoints) throw new Error('Gift income must not count toward points');
  if (COMPANION_LEVEL_FLAGS.levelAffectsPrice) throw new Error('Level must not affect price');
  if (COMPANION_LEVEL_FLAGS.levelGrantsMonetaryBonus) throw new Error('Level must not grant monetary bonuses');
  if (COMPANION_LEVEL_FLAGS.consecutiveL1SuspensionEnabled) throw new Error('L1 suspension must remain disabled');
}
