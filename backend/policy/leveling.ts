import {
  COMPANION_LEVEL_TIERS,
  levelFromScore,
  tierOf as sharedTierOf,
  validateCompanionLevelRules,
  type LevelId,
} from '../../shared/companionLevelRules.js';

export type { LevelId };

/** Level tiers as the older callers read them. Companion level never limits price and never pays a bonus. */
export interface LevelTier {
  level: LevelId;
  label: string;
  scoreMin: number;
  scoreMax: number;
  decayPct: number;
  exposureMultiplier: number;
  weeklyBonusDiamonds: 0;
}

export const LEVEL_TIERS: ReadonlyArray<LevelTier> = COMPANION_LEVEL_TIERS.map(tier => ({
  level: tier.level,
  label: tier.label,
  scoreMin: tier.scoreMin,
  scoreMax: tier.scoreMax ?? Number.POSITIVE_INFINITY,
  decayPct: tier.decayPct,
  exposureMultiplier: tier.exposureMultiplier,
  weeklyBonusDiamonds: 0,
}));

export { levelFromScore };

export function tierOf(level: LevelId): LevelTier {
  const shared = sharedTierOf(level);
  const found = LEVEL_TIERS.find(x => x.level === shared.level);
  if (!found) throw new Error(`Unknown level ${level}`);
  return found;
}

export function validateLevelingConfig() {
  validateCompanionLevelRules();
}
