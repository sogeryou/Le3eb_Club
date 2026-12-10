import { CountrySchema, type Region, type RegionDecision, type RegionStreak } from '../../shared/regions.js';

export type RegionPolicy = {
  version: string; countries: Record<string, Region>; territories: Record<string, Region>;
  weights: { nationality: number; language: number; phone: number; sim: number; store: number; ip: number };
  reviewDays: number; maxGapHours: number; timezoneRegions: Record<string, Region>;
};
export const defaultRegionPolicy: RegionPolicy = {
  version: '1', countries: Object.fromEntries([...'AE BH KW OM QA SA DZ EG IQ JO LB LY MA MR PS SD SO SY TN YE DJ KM'.split(' ').map(code => [code, 'ar'] as [string, Region]), ['TR', 'tr'] as [string, Region]]),
  territories: {}, weights: { nationality: 30, language: 25, phone: 20, sim: 10, store: 10, ip: 5 },
  reviewDays: 30, maxGapHours: 36, timezoneRegions: {},
};
export function loadRegionPolicy(): RegionPolicy {
  if (!process.env.REGION_POLICY_JSON) return defaultRegionPolicy;
  const raw = JSON.parse(process.env.REGION_POLICY_JSON) as Partial<RegionPolicy>;
  const policy = { ...defaultRegionPolicy, ...raw, countries: { ...defaultRegionPolicy.countries, ...raw.countries },
    weights: { ...defaultRegionPolicy.weights, ...raw.weights } };
  if (!policy.version || Object.values(policy.weights).some(w => !Number.isFinite(w) || w <= 0) ||
    !Number.isFinite(policy.reviewDays) || policy.reviewDays < 1 || !Number.isFinite(policy.maxGapHours) || policy.maxGapHours < 1 ||
    [...Object.values(policy.countries), ...Object.values(policy.territories), ...Object.values(policy.timezoneRegions)].some(r => !['ar', 'tr', 'en'].includes(r))) throw new Error('Invalid region policy');
  return policy;
}
export const regionPolicy = loadRegionPolicy();
export type PlacementSignals = { nationality?: string; originTerritory?: string; systemLanguage?: string; phoneCountry?: string;
  simCountry?: string; storeCountry?: string; ipCountry?: string; ipVerified?: boolean; ipAnonymized?: boolean; timezone?: string };
export const countryRegion = (country: string | undefined, policy = regionPolicy): Region | null =>
  country && CountrySchema.safeParse(country).success ? policy.countries[country] ?? 'en' : null;
export const languageRegion = (language?: string): Region | null => {
  const base = language?.toLowerCase().split('-')[0];
  return base === 'ar' || base === 'tr' ? base : null;
};

export function classifyRegion(signals: PlacementSignals, policy = regionPolicy): RegionDecision {
  const scores: Record<Region, number> = { ar: 0, tr: 0, en: 0 };
  const origin = signals.originTerritory && policy.territories[signals.originTerritory] || countryRegion(signals.nationality, policy);
  const language = languageRegion(signals.systemLanguage);
  const phone = countryRegion(signals.phoneCountry, policy);
  const location: [Region | null, number][] = [[countryRegion(signals.simCountry, policy), policy.weights.sim],
    [countryRegion(signals.storeCountry, policy), policy.weights.store],
    [signals.ipVerified && !signals.ipAnonymized ? countryRegion(signals.ipCountry, policy) : null, policy.weights.ip]];
  const evidence: [Region | null, number][] = [[origin, policy.weights.nationality], [language, policy.weights.language], [phone, policy.weights.phone]];
  for (const [region, weight] of evidence) if (region) scores[region] += weight;
  const all = [...evidence, ...location].flatMap(([r]) => r ? [r] : []);
  const conflict = new Set(all).size > 1;
  // Nationality is a hard precedence rule, even when combined proxies outweigh it.
  if (origin) return { region: origin, reason: 'explicit-nationality', conflict, scores, policyVersion: policy.version };
  if (!evidence.some(([r]) => r) || new Set(evidence.flatMap(([r]) => r ? [r] : [])).size > 1) {
    for (const [region, weight] of location) if (region) scores[region] += weight;
  }
  const highest = Math.max(...Object.values(scores));
  const tied = (['ar', 'tr', 'en'] as const).filter(r => highest > 0 && scores[r] === highest);
  const tie = signals.timezone ? policy.timezoneRegions[signals.timezone] : undefined;
  const region = tied.length === 1 ? tied[0] : tie && tied.includes(tie) ? tie : null;
  return { region, reason: region ? 'weighted-evidence' : 'insufficient-or-tied', conflict, scores, policyVersion: policy.version };
}

export function observeRegion(previous: RegionStreak | undefined, current: Region | null | undefined, signals: PlacementSignals, now: number, policy = regionPolicy): RegionStreak {
  if (previous && now <= previous.lastAt) return previous;
  const ip = signals.ipVerified && !signals.ipAnonymized ? countryRegion(signals.ipCountry, policy) : null;
  const language = languageRegion(signals.systemLanguage);
  const candidate = current && ip && ip === language && ip !== current ? ip : null;
  const since = candidate && previous?.candidate === candidate && now - previous.lastAt <= policy.maxGapHours * 3600000 ? previous.since : now;
  return { candidate, since, lastAt: now, reviewRequired: previous?.reviewRequired || Boolean(candidate && now - since >= policy.reviewDays * 86400000) };
}

export function sameRegion(a: { region?: Region } | undefined, b: { region?: Region } | undefined) {
  return Boolean(a?.region && b?.region && a.region === b.region);
}
