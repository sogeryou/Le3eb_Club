import type { PlayerGamePolicy, PlayerServiceItemInput } from '../../../shared/playerApplications';
import { playerAr, playerEn, playerTr, type PlayerMessageKey } from '../../../shared/playerMessages';
import { MobileApiError } from './client';
import type { MobileLocale } from './locale';

const dictionaries = { en: playerEn, ar: playerAr, tr: playerTr } as const;
/** Player copy is the web's own catalogue, so both clients say the same thing. */
export function playerText(locale: MobileLocale, key: PlayerMessageKey, vars: Record<string, string | number> = {}) {
  return dictionaries[locale][key].replace(/\{(\w+)\}/g, (match, name: string) => String(vars[name] ?? match));
}
export type { PlayerMessageKey };
export const serviceLimits = { nameMax: 80, descriptionMax: 300, introMin: 10, introMax: 500, coverIntroMax: 100, accountMax: 64, screenshots: 4 } as const;

const codes: Record<string, PlayerMessageKey> = {
  PLAYER_SERVICE_LIMIT_REACHED: 'player.service.limitReached', PLAYER_LAST_SERVICE_REQUIRED: 'player.service.lastRequired', PLAYER_SERVICE_NOT_FOUND: 'player.service.gone',
  PLAYER_POLICY_VERSION_STALE: 'player.error.stale', PLAYER_GAME_ALREADY_APPROVED: 'player.error.approved', PLAYER_GAME_APPLICATION_PENDING: 'player.apply.pendingAlready',
  PLAYER_FIRST_APPLICATION_PENDING: 'player.apply.pendingAlready', PLAYER_SUSPENDED: 'player.error.suspended', PLAYER_ATTACHMENT_INVALID: 'player.error.image', API_NETWORK: 'player.error.network',
};
/** The sentence for a failed player request. API codes are never shown. */
export function playerErrorKey(error: unknown): PlayerMessageKey {
  const code = error instanceof MobileApiError ? error.code : '';
  const status = error instanceof MobileApiError ? error.status : 0;
  if (Object.hasOwn(codes, code)) return codes[code];
  if (status === 409) return 'player.error.conflict';
  if (status === 422 || status === 400) return 'player.error.field';
  return 'player.error.generic';
}
export const priceRange = (policy: Pick<PlayerGamePolicy, 'priceRanges'>, unit: string) => policy.priceRanges.find(range => range.unit === unit && range.enabled);
export type ServiceDraft = { name: string; description: string; unit: PlayerServiceItemInput['unit']; price: string };
/** What is wrong with a service before it is sent; the server checks again. */
export function serviceProblem(draft: ServiceDraft, policy: Pick<PlayerGamePolicy, 'priceRanges' | 'allowedUnits'>): { key: PlayerMessageKey; vars?: Record<string, number> } | null {
  if (!draft.name.trim() || !draft.description.trim() || !policy.allowedUnits.includes(draft.unit)) return { key: 'player.error.required' };
  const range = priceRange(policy, draft.unit);
  const price = /^\d{1,7}$/.test(draft.price.trim()) ? Number(draft.price.trim()) : NaN;
  if (!range) return { key: 'player.service.priceRejected' };
  if (!(price >= range.minCoins && price <= range.maxCoins)) return { key: 'player.error.price', vars: { min: range.minCoins, max: range.maxCoins } };
  return null;
}
export const serviceInput = (draft: ServiceDraft): PlayerServiceItemInput => ({ name: draft.name.trim(), description: draft.description.trim(), unit: draft.unit, unitPrice: Number(draft.price.trim()) });
