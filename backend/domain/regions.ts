import { CountrySchema, RegionSignalsSchema, type Region, type RegionDecision, type RegionSignals, type RegionStreak } from '../../shared/regions.js';

export type RegionPolicy = {
  version: string; defaultRegion: Region; countries: Record<string, Region>; territories: Record<string, Region>;
  weights: { nationality: number; language: number; phone: number; sim: number; store: number; ip: number };
  reviewDays: number; maxGapHours: number; timezoneRegions: Record<string, Region>;
};
export const defaultRegionPolicy: RegionPolicy = {
  version: '1', defaultRegion: 'en', countries: Object.fromEntries([...'AE BH KW OM QA SA DZ EG IQ JO LB LY MA MR PS SD SO SY TN YE DJ KM'.split(' ').map(code => [code, 'ar'] as [string, Region]), ['TR', 'tr'] as [string, Region]]),
  territories: {}, weights: { nationality: 30, language: 25, phone: 20, sim: 10, store: 10, ip: 5 },
  reviewDays: 30, maxGapHours: 36, timezoneRegions: {},
};
export function loadRegionPolicy(): RegionPolicy {
  if (!process.env.REGION_POLICY_JSON) return defaultRegionPolicy;
  const raw = JSON.parse(process.env.REGION_POLICY_JSON) as Partial<RegionPolicy>;
  const policy = { ...defaultRegionPolicy, ...raw, countries: { ...defaultRegionPolicy.countries, ...raw.countries },
    weights: { ...defaultRegionPolicy.weights, ...raw.weights } };
  if (!policy.version || !['ar', 'tr', 'en'].includes(policy.defaultRegion) || Object.values(policy.weights).some(w => !Number.isFinite(w) || w <= 0) ||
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
  const territory = (!signals.nationality || signals.nationality === 'CY') && signals.originTerritory ? policy.territories[signals.originTerritory] : undefined;
  const origin = territory || countryRegion(signals.nationality, policy);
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

/** Calling-code prefixes for the phone signal. Only the country is kept, never the number. */
const dialCodes: Record<string, string> = {
  '971': 'AE', '973': 'BH', '965': 'KW', '968': 'OM', '974': 'QA', '966': 'SA', '213': 'DZ', '20': 'EG', '964': 'IQ',
  '962': 'JO', '961': 'LB', '218': 'LY', '212': 'MA', '222': 'MR', '970': 'PS', '249': 'SD', '252': 'SO', '963': 'SY',
  '216': 'TN', '967': 'YE', '253': 'DJ', '269': 'KM', '90': 'TR', '1': 'US', '44': 'GB', '49': 'DE', '33': 'FR', '31': 'NL',
  '34': 'ES', '39': 'IT', '7': 'RU', '91': 'IN', '92': 'PK', '62': 'ID', '60': 'MY', '63': 'PH', '86': 'CN', '81': 'JP',
  '82': 'KR', '55': 'BR', '52': 'MX', '61': 'AU', '98': 'IR', '93': 'AF', '880': 'BD', '234': 'NG', '254': 'KE', '27': 'ZA',
};
export function phoneCountry(phone: string | undefined): string | undefined {
  const digits = phone?.replace(/[\s()-]/g, '').replace(/^00/, '+');
  if (!digits?.startsWith('+')) return undefined;
  for (const length of [3, 2, 1]) {
    const code = dialCodes[digits.slice(1, 1 + length)];
    if (code) return code;
  }
  return undefined;
}

/**
 * Server-side IP country. Only trusted when an operator has put the service behind
 * a provider that sets it (REGION_IP_COUNTRY_HEADER, e.g. cf-ipcountry). Tor/unknown
 * markers count as anonymised (weight 0). Without a configured provider IP is neutral.
 */
export function ipSignal(get: (header: string) => string | undefined, remoteAddress?: string): Pick<PlacementSignals, 'ipCountry' | 'ipVerified' | 'ipAnonymized'> {
  const header = process.env.REGION_IP_COUNTRY_HEADER;
  const trusted = (process.env.REGION_TRUSTED_PROXY_IPS ?? "").split(",").map(s => s.trim()).filter(Boolean);
  if (!header || !remoteAddress || !trusted.includes(remoteAddress)) return {};
  const value = get(header)?.trim().toUpperCase();
  if (!value) return {};
  const anonymousHeader = process.env.REGION_IP_ANONYMIZED_HEADER;
  if (anonymousHeader && get(anonymousHeader) === "true") return { ipVerified: true, ipAnonymized: true };
  if (value === 'T1' || value === 'XX' || value === 'A1' || value === 'A2') return { ipVerified: true, ipAnonymized: true };
  return CountrySchema.safeParse(value).success ? { ipCountry: value, ipVerified: true } : {};
}

/** What is stored with each decision: derived countries/languages only, no IP, phone number or device id. */
export type SignalSnapshot = Omit<PlacementSignals, 'ipVerified'> & { platform?: string };

export function placementSignals(input: {
  nationality?: string; phone?: string; client?: RegionSignals; ip?: ReturnType<typeof ipSignal>;
}): PlacementSignals {
  const client = input.client;
  return {
    nationality: input.nationality, originTerritory: client?.originTerritory, systemLanguage: client?.systemLanguage, phoneCountry: phoneCountry(input.phone),
    simCountry: client?.simCountry, storeCountry: client?.storeCountry, timezone: client?.timezone, ...input.ip,
  };
}

export function snapshotOf(signals: PlacementSignals, platform?: string): SignalSnapshot {
  const { ipVerified: _ignored, ...rest } = signals;
  return Object.fromEntries(Object.entries({ ...rest, platform }).filter(([, v]) => v !== undefined)) as SignalSnapshot;
}

export function parseClientSignals(raw: unknown): RegionSignals | undefined {
  const parsed = RegionSignalsSchema.safeParse(raw);
  return parsed.success ? parsed.data : undefined;
}

/** Single registration country field (`ZZ` = unspecified other country -> rely on other signals / default fallback). */
export function registrationOriginCountry(input: { country?: string; nationality?: string }): string | undefined {
  if (input.nationality && CountrySchema.safeParse(input.nationality).success) return input.nationality;
  if (input.country && input.country !== 'ZZ' && CountrySchema.safeParse(input.country).success) return input.country;
  return undefined;
}

type PlaceableUser = { region?: Region; regionDecision?: RegionDecision; regionReviewRequired?: boolean; regionStreak?: RegionStreak; systemLanguage?: string };

/** Registration: decide once and lock. Ties or no evidence fall back to the default region and queue operations review. */
export function placeAtRegistration<T extends PlaceableUser>(user: T, signals: PlacementSignals, platform: string | undefined, now: number, policy = regionPolicy): T {
  const decision = classifyRegion(signals, policy);
  const usedDefault = !decision.region;
  const assignedRegion = decision.region ?? policy.defaultRegion;
  return {
    ...user,
    region: assignedRegion,
    regionDecision: {
      ...decision,
      region: assignedRegion,
      reason: usedDefault ? 'default-fallback-review' : decision.reason,
      signals: snapshotOf(signals, platform),
      decidedAt: now,
      source: 'registration',
    },
    regionReviewRequired: usedDefault || decision.conflict,
    ...(signals.systemLanguage ? { systemLanguage: signals.systemLanguage } : {}),
  };
}

/** Login: never moves a user. A long mismatch only flags the account for operations review. */
export function observeAtLogin(user: PlaceableUser, signals: PlacementSignals, now: number, policy = regionPolicy) {
  if (!user.region) return;
  const streak = observeRegion(user.regionStreak, user.region, signals, now, policy);
  user.regionStreak = streak;
  if (streak.reviewRequired) user.regionReviewRequired = true;
  if (signals.systemLanguage) user.systemLanguage = signals.systemLanguage;
}
