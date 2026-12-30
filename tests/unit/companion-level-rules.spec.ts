import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_WEEKLY_CAP_PTS,
  COMPANION_LEVEL_FLAGS,
  COMPANION_LEVEL_TIERS,
  EXPOSURE_POOL_CAPS,
  UNRANKED_EXPOSURE_DEFAULT,
  computeInactivityPenalty,
  computeWeeklyDecay,
  evaluateWeeklyTasks,
  levelFromScore,
  previousRiyadhWeekBounds,
  resolveExposureProfile,
  riyadhCalendarDay,
  riyadhWeekBounds,
  riyadhWeekBoundsFromKey,
  settleCompanionWeek,
  validateCompanionLevelRules,
  type CompanionWeeklyStatsInput,
} from '../../shared/companionLevelRules.js';
import { rankCompanions, scoreSingle, type CompanionRankCandidate, type RankingContext } from '../../backend/algo/m6Exposure.js';

const zeroStats = (): CompanionWeeklyStatsInput => ({
  loginDays: 0,
  postDays: 0,
  greetingsReplied: 0,
  replyTimelyCount: 0,
  replyTotalCount: 0,
  acceptTimelyCount: 0,
  acceptTotalCount: 0,
  newUsersServed: 0,
  repeatUsersServed: 0,
  totalStars: 0,
  qualifyingOrderDiamonds: 0,
  qualifyingOrderCount: 0,
});

describe('shared companion level & task rules', () => {
  it('validates unified rule invariants with zero money/price coupling or suspension', () => {
    expect(() => validateCompanionLevelRules()).not.toThrow();
    expect(COMPANION_LEVEL_TIERS).toHaveLength(6);
    expect(COMPANION_LEVEL_TIERS.map(t => t.exposureMultiplier)).toEqual([1.0, 1.05, 1.1, 1.15, 1.25, 1.35]);
    expect(COMPANION_LEVEL_FLAGS).toEqual({
      giftIncomeCountsForPoints: false,
      levelAffectsPrice: false,
      levelGrantsMonetaryBonus: false,
      consecutiveL1SuspensionEnabled: false,
      buyersCanSeeCompanionLevel: false,
      historicalBackfillEnabled: false,
    });
    expect(EXPOSURE_POOL_CAPS).toEqual({ FEATURED: 8, NORMAL: 15, NEWCOMER: 3 });
    expect(UNRANKED_EXPOSURE_DEFAULT).toEqual({ pool: 'NORMAL', multiplier: 1.0 });
  });

  it('maps level thresholds accurately without gaps', () => {
    expect(levelFromScore(-10)).toBe(1);
    expect(levelFromScore(0)).toBe(1);
    expect(levelFromScore(99)).toBe(1);
    expect(levelFromScore(100)).toBe(2);
    expect(levelFromScore(299)).toBe(2);
    expect(levelFromScore(300)).toBe(3);
    expect(levelFromScore(699)).toBe(3);
    expect(levelFromScore(700)).toBe(4);
    expect(levelFromScore(1499)).toBe(4);
    expect(levelFromScore(1500)).toBe(5);
    expect(levelFromScore(2999)).toBe(5);
    expect(levelFromScore(3000)).toBe(6);
    expect(levelFromScore(99999)).toBe(6);
  });

  it('computes Asia/Riyadh Monday 00:00 week boundaries accurately', () => {
    // 2026-12-27 23:59:59.999 Asia/Riyadh = 2026-12-27T20:59:59.999Z (Sunday night in Riyadh -> week 2026-12-21)
    const sundayEndRiyadh = Date.parse('2026-12-27T20:59:59.999Z');
    // 2026-12-28 00:00:00.000 Asia/Riyadh = 2026-12-27T21:00:00.000Z (Monday midnight in Riyadh -> week 2026-12-28)
    const mondayStartRiyadh = Date.parse('2026-12-27T21:00:00.000Z');

    expect(riyadhCalendarDay(sundayEndRiyadh)).toBe('2026-12-27');
    expect(riyadhCalendarDay(mondayStartRiyadh)).toBe('2026-12-28');

    const w1 = riyadhWeekBounds(sundayEndRiyadh);
    const w2 = riyadhWeekBounds(mondayStartRiyadh);
    expect(w1.weekKey).toBe('2026-12-21');
    expect(w2.weekKey).toBe('2026-12-28');
    expect(w1.weekEndAt).toBe(w2.weekStartAt);
    expect(w2.weekStartAt).toBe(mondayStartRiyadh);

    // At Monday 04:00 Riyadh, previous week is 2026-12-21
    const monday4amRiyadh = Date.parse('2026-12-28T01:00:00.000Z');
    expect(previousRiyadhWeekBounds(monday4amRiyadh).weekKey).toBe('2026-12-21');

    expect(riyadhWeekBoundsFromKey('2026-12-28').weekStartAt).toBe(mondayStartRiyadh);
    expect(() => riyadhWeekBoundsFromKey('2026-12-29')).toThrow(/Monday/);
    expect(() => riyadhWeekBoundsFromKey('not-a-date')).toThrow();
  });

  it('evaluates all 9 task rules, caps, zero-activity rate = 0, and uncapped revenue', () => {
    // Zero activity yields 0 pts (never awards 35 pts for 0 incoming turns/orders)
    const empty = evaluateWeeklyTasks(zeroStats());
    expect(empty.totalEarned).toBe(0);
    expect(empty.responseRate).toBeNull();
    expect(empty.acceptanceRate).toBeNull();
    expect(empty.tasks).toHaveLength(9);

    // Activity tasks cap at 150 even if raw counts exceed targets
    const maxed = evaluateWeeklyTasks({
      loginDays: 7,
      postDays: 7,
      greetingsReplied: 20,
      replyTimelyCount: 10,
      replyTotalCount: 10,
      acceptTimelyCount: 9,
      acceptTotalCount: 10,
      newUsersServed: 15,
      repeatUsersServed: 30,
      totalStars: 200,
      qualifyingOrderDiamonds: 4000,
      qualifyingOrderCount: 45,
    });
    expect(maxed.taskPoints).toEqual({
      login: 15,
      post: 15,
      greet: 50,
      reply: 35,
      accept: 35,
      newUsers: 100,
      repeatUsers: 100,
      rating: 50,
      revenue: 200,
    });
    expect(maxed.activityPoints).toBe(ACTIVITY_WEEKLY_CAP_PTS);
    expect(maxed.activityCapRemaining).toBe(0);
    expect(maxed.servicePoints).toBe(450);
    expect(maxed.totalEarned).toBe(600);

    // Rate and rating intermediate tiers
    const mid = evaluateWeeklyTasks({
      ...zeroStats(),
      replyTimelyCount: 3,
      replyTotalCount: 4, // 75% -> 20
      acceptTimelyCount: 3,
      acceptTotalCount: 5, // 60% -> 5
      totalStars: 100, // 100 -> 30
    });
    expect(mid.taskPoints.reply).toBe(20);
    expect(mid.taskPoints.accept).toBe(5);
    expect(mid.taskPoints.rating).toBe(30);
  });

  it('applies decay protection on level-up, caps inactivity penalty at -200, floors at 0, and never suspends', () => {
    expect(computeWeeklyDecay(3, 500, false)).toBe(25);
    expect(computeWeeklyDecay(3, 500, true)).toBe(0);
    expect(computeInactivityPenalty(1)).toBe(50);
    expect(computeInactivityPenalty(4)).toBe(200);
    expect(computeInactivityPenalty(8)).toBe(200);

    // Level-up protection suppresses decay next week
    const protectedWeek = settleCompanionWeek(
      { isRanked: true, level: 3, score: 400, justLeveledUpLastWeek: true, weeksWithoutOrder: 0, consecutiveL1Weeks: 0 },
      { ...zeroStats(), qualifyingOrderDiamonds: 20, qualifyingOrderCount: 1 },
    );
    expect(protectedWeek.decayPoints).toBe(0);
    expect(protectedWeek.penaltyPoints).toBe(0);
    expect(protectedWeek.newScore).toBe(401);

    // Consecutive L1 weeks NEVER suspend, and score floors at 0
    const longL1 = settleCompanionWeek(
      { isRanked: true, level: 1, score: 30, justLeveledUpLastWeek: false, weeksWithoutOrder: 5, consecutiveL1Weeks: 10 },
      zeroStats(),
    );
    expect(longL1.penaltyPoints).toBe(200);
    expect(longL1.newScore).toBe(0);
    expect(longL1.newLevel).toBe(1);
    expect(longL1.suspended).toBe(false);
    expect(longL1.weeklyBonusDiamonds).toBe(0);
  });

  it('gives unranked companions fair NORMAL 1.0x default exposure and never starves any level', () => {
    expect(resolveExposureProfile(null)).toEqual({ pool: 'NORMAL', multiplier: 1.0, isUnrankedDefault: true });
    expect(resolveExposureProfile(1)).toEqual({ pool: 'NEWCOMER', multiplier: 1.0, isUnrankedDefault: false });
    expect(resolveExposureProfile(6)).toEqual({ pool: 'FEATURED', multiplier: 1.35, isUnrankedDefault: false });
    expect(resolveExposureProfile(6, { 6: 1.5 })).toEqual({ pool: 'FEATURED', multiplier: 1.5, isUnrankedDefault: false });

    const ctx: RankingContext = {
      weights: { wOrder: 0.4, wRating: 0.35, wActive: 0.25, wBizGlobal: 0.15 },
      nowSeed: 7,
      jitterAmplitude: 0,
    };
    const base: Omit<CompanionRankCandidate, 'companionId' | 'level'> = {
      impressions24h: 1,
      clicks24h: 2,
      completedOrders30d: 3,
      avgRating: 4.5,
      activityScore: 60,
      orderRecencyHours: 12,
      availability: 'ONLINE',
    };
    const unrankedScore = scoreSingle({ companionId: 'u', level: null, ...base }, ctx);
    const l1Score = scoreSingle({ companionId: 'l1', level: 1, ...base }, ctx);
    const l6Score = scoreSingle({ companionId: 'l6', level: 6, ...base }, ctx);
    expect(unrankedScore.finalScore).toBeCloseTo(l1Score.finalScore, 6);
    expect(l6Score.finalScore).toBeGreaterThan(unrankedScore.finalScore);

    // 4 unranked companions with limit 4 -> all 4 returned (zero starvation!)
    const allUnranked = ['a', 'b', 'c', 'd'].map(id => ({ companionId: id, level: null, ...base }));
    const ranked = rankCompanions(allUnranked, ctx, 4);
    expect(ranked).toHaveLength(4);
    expect(ranked.every(r => r.pool === 'NORMAL')).toBe(true);
  });
});
