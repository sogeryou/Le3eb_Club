import type { PlayerApplicationSubmitInput, PlayerGamePolicy, PlayerServiceItemInput } from '../../../shared/playerApplications';
import { PLAYER_RULES_VERSION, playerAr, playerEn, playerTr, type PlayerMessageKey } from '../../../shared/playerMessages';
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
  PLAYER_FIRST_APPLICATION_PENDING: 'player.apply.pendingAlready', PLAYER_SUSPENDED: 'player.error.suspended', PLAYER_GAME_NOT_FOUND: 'player.apply.closed', UPLOAD_INVALID: 'player.error.image', UPLOAD_FAILED: 'player.error.image', UPLOAD_MIME_INVALID: 'player.error.image', PLAYER_ATTACHMENT_INVALID: 'player.error.image', API_NETWORK: 'player.error.network',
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

export type ApplyType = 'FIRST_PLAYER' | 'ADD_GAME' | 'EDIT_GAME_PROFILE';
type Answers = { gameDetails?: Partial<PlayerApplicationSubmitInput['gameDetails']>; presentation?: Partial<PlayerApplicationSubmitInput['presentation']>; services?: Partial<PlayerServiceItemInput>[] };
type Draft = { draftId: string; version: number; form: Answers };
export const applyFields = ['rank', 'server', 'role', 'platform', 'style'] as const;
export type ApplyField = typeof applyFields[number];
/** Everything the application form edits. Image keys are storage keys. */
export type ApplyForm = { details: Record<ApplyField | 'gameAccountId' | 'introduction', string>; screenshotKeys: string[]; coverImageKey: string | null; coverIntro: string; service: ServiceDraft; rulesAccepted: boolean };
export type ApplyProblem = { field: ApplyField | 'introduction' | 'screenshots' | 'cover' | 'coverIntro' | 'service' | 'rules'; key: PlayerMessageKey; vars?: Record<string, number> };

/** An empty form, or the answers the server kept after a refusal or withdrawal. */
export function applyFormFrom(policy: Pick<PlayerGamePolicy, 'allowedUnits'>, answers?: Answers | null): ApplyForm {
  const d = answers?.gameDetails, p = answers?.presentation, s = answers?.services?.[0];
  const unit = s?.unit && policy.allowedUnits.includes(s.unit) ? s.unit : policy.allowedUnits[0] ?? 'hour';
  return {
    details: { gameAccountId: d?.gameAccountId ?? '', rank: d?.rank ?? '', server: d?.server ?? '', role: d?.role ?? '', platform: d?.platform ?? '', style: d?.style ?? '', introduction: d?.introduction ?? '' },
    screenshotKeys: [...(d?.screenshotKeys ?? [])], coverImageKey: p?.coverImageKey ?? null, coverIntro: p?.coverIntro ?? '',
    service: { name: s?.name ?? '', description: s?.description ?? '', unit, price: s?.unitPrice === undefined ? '' : String(s.unitPrice) }, rulesAccepted: false,
  };
}
/** The first thing wrong with an application, in the order the form shows it; the server checks again. */
export function applyProblem(form: ApplyForm, policy: PlayerGamePolicy, type: ApplyType): ApplyProblem | null {
  for (const rule of policy.fields) if (rule.visible && rule.required && !form.details[rule.field].trim()) return { field: rule.field, key: 'player.error.required' };
  const intro = form.details.introduction.trim().length;
  if (intro < serviceLimits.introMin || intro > serviceLimits.introMax) return { field: 'introduction', key: 'player.error.intro', vars: { min: serviceLimits.introMin, max: serviceLimits.introMax } };
  if (policy.screenshotRequired && !form.screenshotKeys.length) return { field: 'screenshots', key: 'player.error.screenshot' };
  if (!form.coverImageKey) return { field: 'cover', key: 'player.error.cover' };
  const caption = form.coverIntro.trim().length;
  if (caption < 1 || caption > serviceLimits.coverIntroMax) return { field: 'coverIntro', key: 'player.error.coverIntro', vars: { max: serviceLimits.coverIntroMax } };
  const service = type === 'EDIT_GAME_PROFILE' ? null : serviceProblem(form.service, policy);
  if (service) return { field: 'service', ...service };
  if (!form.rulesAccepted) return { field: 'rules', key: 'player.error.rules' };
  return null;
}
/** The submit body. A restored draft is named with its version, or the server refuses it. A profile update never carries prices. */
export function applyInput(form: ApplyForm, context: { type: ApplyType; gameId: string; policyVersion: string; draft?: Pick<Draft, 'draftId' | 'version'> | null }): PlayerApplicationSubmitInput {
  const optional = (value: string) => value.trim() || undefined;
  const d = form.details;
  return {
    type: context.type, gameId: context.gameId, ...(context.draft ? { draftId: context.draft.draftId, draftVersion: context.draft.version } : {}),
    policyVersion: context.policyVersion, rulesVersion: PLAYER_RULES_VERSION, rulesAccepted: true,
    gameDetails: { gameAccountId: optional(d.gameAccountId), rank: optional(d.rank), server: optional(d.server), role: optional(d.role), platform: optional(d.platform), style: optional(d.style),
      introduction: d.introduction.trim(), screenshotKeys: form.screenshotKeys },
    presentation: { coverImageKey: form.coverImageKey, coverIntro: form.coverIntro.trim() },
    ...(context.type === 'EDIT_GAME_PROFILE' ? {} : { services: [serviceInput(form.service)] }),
  };
}
