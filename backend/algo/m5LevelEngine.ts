import {
  computeInactivityPenalty,
  evaluateWeeklyTasks,
  settleCompanionWeek,
  type CompanionWeeklyStatsInput,
  type LevelId,
} from '../../shared/companionLevelRules.js';

export type WeeklyStatsInput = CompanionWeeklyStatsInput;

export interface PlayerRankingSnapshot {
  isRanked?: boolean;
  level: LevelId;
  score: number;
  consecutiveL1Weeks: number;
  noOrderWeeks: number;
  suspended: boolean;
  justLeveledUpLastWeek: boolean;
}

export function computePointsBreakdown(stats: WeeklyStatsInput) {
  return evaluateWeeklyTasks(stats).taskPoints;
}

export function computePenalty(weeksWithoutOrder: number) {
  return computeInactivityPenalty(weeksWithoutOrder);
}

export function computeWeekly(
  prev: PlayerRankingSnapshot,
  stats: WeeklyStatsInput,
  options?: { isPartialOnboardingWeek?: boolean },
) {
  const result = settleCompanionWeek(
    {
      isRanked: prev.isRanked ?? true,
      level: prev.level,
      score: prev.score,
      justLeveledUpLastWeek: prev.justLeveledUpLastWeek,
      weeksWithoutOrder: prev.noOrderWeeks,
      consecutiveL1Weeks: prev.consecutiveL1Weeks,
    },
    stats,
    options,
  );
  return {
    pointsBreakdown: result.evaluation.taskPoints,
    activityScore: result.evaluation.activityPoints,
    serviceScore: result.evaluation.servicePoints,
    totalEarned: result.evaluation.totalEarned,
    penaltyPoints: result.penaltyPoints,
    decayPoints: result.decayPoints,
    scoreDelta: result.scoreDelta,
    newScore: result.newScore,
    newLevel: result.newLevel,
    leveledUp: result.leveledUp,
    weeklyBonusDiamonds: result.weeklyBonusDiamonds,
    newWeeksWithoutOrder: result.newWeeksWithoutOrder,
    newConsecutiveL1Weeks: result.newConsecutiveL1Weeks,
    suspended: result.suspended,
    suspensionWeeks: 0 as const,
  };
}
