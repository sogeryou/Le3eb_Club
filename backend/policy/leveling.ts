export type LevelId = 1 | 2 | 3 | 4 | 5 | 6;

export interface LevelTier {
  level: LevelId;
  label: string;
  scoreMin: number;
  scoreMax: number;
  decayPct: number;
  weeklyBonusDiamonds: number;
}

export const LEVEL_TIERS: ReadonlyArray<LevelTier> = [
  { level: 1, label: 'L1', scoreMin: 0, scoreMax: 99, decayPct: 0.02, weeklyBonusDiamonds: 0 },
  { level: 2, label: 'L2', scoreMin: 100, scoreMax: 299, decayPct: 0.04, weeklyBonusDiamonds: 0 },
  { level: 3, label: 'L3', scoreMin: 300, scoreMax: 699, decayPct: 0.05, weeklyBonusDiamonds: 0 },
  { level: 4, label: 'L4', scoreMin: 700, scoreMax: 1499, decayPct: 0.06, weeklyBonusDiamonds: 50 },
  { level: 5, label: 'L5', scoreMin: 1500, scoreMax: 2999, decayPct: 0.07, weeklyBonusDiamonds: 100 },
  { level: 6, label: 'L6', scoreMin: 3000, scoreMax: Number.POSITIVE_INFINITY, decayPct: 0.08, weeklyBonusDiamonds: 200 },
];

export function levelFromScore(score: number): LevelId {
  for (const t of LEVEL_TIERS) {
    if (score >= t.scoreMin && score <= t.scoreMax) return t.level;
  }
  return 1;
}

export function tierOf(level: LevelId): LevelTier {
  const t = LEVEL_TIERS.find(x => x.level === level);
  if (!t) throw new Error(`Unknown level ${level}`);
  return t;
}

/**
 * Groups companions for the recommendation ranking by their price, as it always has.
 * It limits no price: a companion's price is bounded only by the game's own range.
 * How the ranking should group companions is an open product decision.
 */
const RANKING_PRICE_GROUPS: ReadonlyArray<{ level: LevelId; min: number; max: number }> = [
  { level: 1, min: 5, max: 9 },
  { level: 2, min: 8, max: 14 },
  { level: 3, min: 12, max: 19 },
  { level: 4, min: 17, max: 26 },
  { level: 5, min: 24, max: 35 },
  { level: 6, min: 30, max: 60 },
];

export function rankingGroupFromPrice(price: number): LevelId {
  for (const group of RANKING_PRICE_GROUPS) {
    if (price >= group.min && price <= group.max) return group.level;
  }
  return 1;
}

export function validateLevelingConfig() {
  for (let i = 0; i < LEVEL_TIERS.length; i++) {
    const t = LEVEL_TIERS[i];
    if (i > 0 && t.scoreMin !== LEVEL_TIERS[i - 1].scoreMax + 1) throw new Error(`L${t.level} score gap`);
  }
}
