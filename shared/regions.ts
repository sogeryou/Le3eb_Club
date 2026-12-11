import { z } from 'zod';

export const regions = ['ar', 'tr', 'en'] as const;
export type Region = typeof regions[number];
export const RegionSchema = z.enum(regions);
export const countryCodes = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');
export const CountrySchema = z.string().refine(value => countryCodes.includes(value), 'Use an ISO country code');
export const RegistrationCountrySchema = z.union([CountrySchema, z.literal('ZZ')]);
const timezone = z.string().max(80).refine(value => {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
});
/** Client observations are advisory. Never accepts IP, phone, scores or a final region. */
export const RegionSignalsSchema = z.object({
  platform: z.enum(['web', 'android', 'ios']).default('web'),
  originTerritory: z.string().regex(/^[a-z0-9-]{1,64}$/).optional(),
  systemLanguage: z.string().regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/).max(64).optional(),
  timezone: timezone.optional(),
  storeCountry: CountrySchema.optional(),
  simCountry: CountrySchema.optional(),
}).strict().refine(value => !value.simCountry || value.platform === 'android', 'SIM is Android-only')
  .refine(value => value.platform !== 'web' || (!value.storeCountry && !value.simCountry), 'App-only signal');

export type RegionSignals = z.infer<typeof RegionSignalsSchema>;
export type RegionDecision = {
  region: Region | null; reason: string; conflict: boolean; scores: Record<Region, number>; policyVersion: string;
  /** Derived signals behind the decision (countries/languages only) and when it was made, for operations review. */
  signals?: Record<string, string | boolean>; decidedAt?: number; source?: 'registration' | 'migration';
};
export type RegionStreak = { candidate: Region | null; since: number; lastAt: number; reviewRequired: boolean };
/** Purchased coins are kept on a region change; gifted coins are cleared; diamonds need a payout or an explicit waiver. */
export type RegionAssetSnapshot = {
  purchasedCoins: number; giftedCoins: number; diamonds: number;
  activeOrders: string[]; unsettledOrders: string[]; pendingWithdrawals: string[]; pendingRecharges: string[]; revision: string;
};
export type RegionChangeRequest = {
  id: string; userId: string; from: Region | null; target: Region; reason: string;
  waiveDiamonds: boolean; acknowledgedAssetLoss: true; snapshot: RegionAssetSnapshot;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED'; createdAt: number; expiresAt: number;
  reviewedAt?: number; reviewedBy?: string; reviewReason?: string;
};
