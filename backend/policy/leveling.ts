import {
  COMPANION_LEVEL_TIERS,
  levelFromScore,
  tierOf as sharedTierOf,
  validateCompanionLevelRules,
  type LevelId,
} from '../../shared/companionLevelRules.js';

export type { LevelId };

/**
 * Legacy-compatible tier shape.
 *
 * `minRateUsd` and `maxRateUsd` are retained solely so untouched client files
 * (`PlayerLevelPages.tsx`) continue compiling while the separate frontend PR
 * removes price copy. Companion level NEVER restricts unit price and NEVER
 * grants monetary bonuses (`weeklyBonusDiamonds` is always 0).
 */
export interface LevelTier {
  level: LevelId;
  label: string;
  scoreMin: number;
  scoreMax: number;
  decayPct: number;
  exposureMultiplier: number;
  weeklyBonusDiamonds: 0;
  /** @deprecated Removed from pricing enforcement; kept temporarily for untouched client UI. */
  minRateUsd: number;
  /** @deprecated Removed from pricing enforcement; kept temporarily for untouched client UI. */
  maxRateUsd: number;
}

const LEGACY_DISPLAY_RATE_BANDS: Readonly<Record<LevelId, { minRateUsd: number; maxRateUsd: number }>> = {
  1: { minRateUsd: 5, maxRateUsd: 9 },
  2: { minRateUsd: 8, maxRateUsd: 14 },
  3: { minRateUsd: 12, maxRateUsd: 19 },
  4: { minRateUsd: 17, maxRateUsd: 26 },
  5: { minRateUsd: 24, maxRateUsd: 35 },
  6: { minRateUsd: 30, maxRateUsd: 60 },
};

export const LEVEL_TIERS: ReadonlyArray<LevelTier> = COMPANION_LEVEL_TIERS.map(tier => ({
  level: tier.level,
  label: tier.label,
  scoreMin: tier.scoreMin,
  scoreMax: tier.scoreMax ?? Number.POSITIVE_INFINITY,
  decayPct: tier.decayPct,
  exposureMultiplier: tier.exposureMultiplier,
  weeklyBonusDiamonds: 0,
  minRateUsd: LEGACY_DISPLAY_RATE_BANDS[tier.level].minRateUsd,
  maxRateUsd: LEGACY_DISPLAY_RATE_BANDS[tier.level].maxRateUsd,
}));

export { levelFromScore };

export function tierOf(level: LevelId): LevelTier {
  const shared = sharedTierOf(level);
  const found = LEVEL_TIERS.find(x => x.level === shared.level);
  if (!found) throw new Error(`Unknown level ${level}`);
  return found;
}

/** @deprecated Companion level no longer restricts unit prices; kept only until legacy regression test is retired. */
export function assertRateInLevelBand(level: LevelId, hourlyRateUsd: number) {
  const tier = tierOf(level);
  const band = { min: tier.minRateUsd, max: tier.maxRateUsd };
  if (!Number.isFinite(hourlyRateUsd) || hourlyRateUsd <= 0) return { ok: false, reason: 'PRICE_INVALID', band };
  if (hourlyRateUsd < tier.minRateUsd || hourlyRateUsd > tier.maxRateUsd) return { ok: false, reason: 'PRICE_OUT_OF_LEVEL_BAND', band };
  return { ok: true, band };
}

/** @deprecated No longer used by recommendation ranking; real stored companion levels are used instead. */
export function levelFromHourlyRate(hourlyRateUsd: number): LevelId {
  for (const t of LEVEL_TIERS) {
    if (hourlyRateUsd >= t.minRateUsd && hourlyRateUsd <= t.maxRateUsd) return t.level;
  }
  return 1;
}

export function validateLevelingConfig() {
  validateCompanionLevelRules();
}
