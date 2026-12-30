import { CONTENT_WORDLIST_BLOCKED_CODE } from '@shared/moderation';
import {
  PLAYER_APPLICATION_ERROR_CODES as E,
  PLAYER_COVER_INTRO_MAX,
  PLAYER_COVER_INTRO_MIN,
  PLAYER_INTRO_MAX,
  PLAYER_INTRO_MIN,
  type PlayerApplicationSubmitInput,
  type PlayerApplicationType,
  type PlayerDraftDetail,
  type PlayerGameEdit,
  type PlayerGamePolicy,
  type PlayerGameSummary,
} from '@shared/playerApplications';
import type { GameField } from '@shared/gameOptions';
import type { ServiceUnit } from '@shared/serviceUnits';
import type { MessageKey } from '../../i18n/messages';
import { AgencyApiError } from '../../services/agencyApi';

/** What one game row on Game Services says about its applications. */
export type PlayerGameState =
  | { kind: 'pending' }
  | { kind: 'rejected'; reason: string | null }
  | { kind: 'editPending' }
  | { kind: 'editRejected'; reason: string }
  | { kind: 'live' };

export function playerGameState(game: PlayerGameSummary): PlayerGameState {
  if (game.status === 'PENDING_REVIEW') return { kind: 'pending' };
  if (game.status === 'REJECTED') return { kind: 'rejected', reason: game.latestRejectionReason };
  if (game.pendingApplicationId) return { kind: 'editPending' };
  if (game.latestRejectionReason) return { kind: 'editRejected', reason: game.latestRejectionReason };
  return { kind: 'live' };
}

/** How a failed submit is shown: next to a field, as a page message, or by reloading the form. */
export type PlayerSubmitFailure =
  | { kind: 'field'; field: string; message: MessageKey }
  | { kind: 'reload'; message: MessageKey }
  | { kind: 'message'; message: MessageKey };

const FIELD_ALIASES: Record<string, string> = {
  coverImage: 'cover', coverImageKey: 'cover', screenshot: 'screenshots', screenshotKeys: 'screenshots',
  unitPrice: 'price', name: 'serviceName', description: 'serviceDescription', voiceGreeting: 'voice', intro: 'introduction',
};

/** The typed text inputs of the form: the only places a wording message can be shown. */
const TEXT_FIELDS = ['gameAccountId', 'rank', 'server', 'role', 'platform', 'style', 'introduction', 'coverIntro', 'serviceName', 'serviceDescription'];

export function classifyPlayerFailure(error: unknown): PlayerSubmitFailure {
  if (!(error instanceof AgencyApiError) || error.status === 0) return { kind: 'message', message: 'player.error.network' };
  switch (error.code) {
    case E.POLICY_VERSION_STALE: return { kind: 'reload', message: 'player.error.stale' };
    case E.VERSION_CONFLICT:
    case E.DRAFT_NOT_FOUND: return { kind: 'reload', message: 'player.error.conflict' };
    case E.GAME_ALREADY_APPROVED: return { kind: 'message', message: 'player.error.approved' };
    case E.GAME_APPLICATION_PENDING:
    case E.FIRST_APPLICATION_PENDING: return { kind: 'message', message: 'player.apply.pendingAlready' };
    case E.SUSPENDED: return { kind: 'message', message: 'player.error.suspended' };
    case E.GAME_NOT_FOUND: return { kind: 'message', message: 'player.apply.closed' };
  }
  // Refused for its wording: said under the named field, or as a page message when none is named.
  if (error.code === CONTENT_WORDLIST_BLOCKED_CODE) {
    const field = error.field && (FIELD_ALIASES[error.field] ?? error.field);
    return field && TEXT_FIELDS.includes(field)
      ? { kind: 'field', field, message: 'player.error.wordlist' }
      : { kind: 'message', message: 'player.error.wordlistAny' };
  }
  if (error.status === 422 && error.field) {
    const field = FIELD_ALIASES[error.field] ?? error.field;
    const message: MessageKey = field === 'cover' || field === 'screenshots' ? 'player.error.image'
      : field === 'voice' ? 'voice.error.rejected' : 'player.error.field';
    return { kind: 'field', field, message };
  }
  if (error.status === 409) return { kind: 'reload', message: 'player.error.conflict' };
  return { kind: 'message', message: 'player.error.generic' };
}

/** Everything the per-game form edits. Image keys are storage keys; previews live in the page. */
export type PlayerGameForm = {
  details: Record<GameField, string> & { gameAccountId: string; introduction: string };
  screenshotKeys: string[];
  coverImageKey: string | null;
  coverIntro: string;
  /** The uploaded voice greeting, or null for none. */
  voice: { audioKey: string; durationSec: number } | null;
  service: { name: string; description: string; unit: ServiceUnit | ''; price: string };
  rulesAccepted: boolean;
};

export const emptyPlayerGameForm = (): PlayerGameForm => ({
  details: { gameAccountId: '', rank: '', server: '', role: '', platform: '', style: '', introduction: '' },
  screenshotKeys: [],
  coverImageKey: null,
  coverIntro: '',
  voice: null,
  service: { name: '', description: '', unit: '', price: '' },
  rulesAccepted: false,
});

const text = (value: string | null | undefined) => value ?? '';

/** Fills the form from a restored draft (after a rejection) or the approved profile (an edit). */
export function playerFormFrom(source: { draft?: PlayerDraftDetail | null; edit?: PlayerGameEdit | null }): PlayerGameForm {
  const form = emptyPlayerGameForm();
  const d = source.draft?.form.gameDetails ?? source.edit?.gameDetails;
  const p = source.draft?.form.presentation ?? source.edit?.presentation;
  if (d) {
    form.details = {
      gameAccountId: text(d.gameAccountId), rank: text(d.rank), server: text(d.server), role: text(d.role),
      platform: text(d.platform), style: text(d.style), introduction: text(d.introduction),
    };
    form.screenshotKeys = [...(d.screenshotKeys ?? [])];
  }
  if (p) {
    form.coverImageKey = p.coverImageKey ?? null;
    form.coverIntro = text(p.coverIntro);
    const voice = p.voiceGreeting;
    // A duration without a stored recording is from before recordings existed: no greeting.
    form.voice = voice?.audioKey ? { audioKey: voice.audioKey, durationSec: voice.durationSec } : null;
  }
  const service = source.draft?.form.services?.[0];
  if (service) {
    form.service = {
      name: text(service.name), description: text(service.description), unit: service.unit ?? '',
      price: service.unitPrice === undefined ? '' : String(service.unitPrice),
    };
  }
  return form;
}

export type PlayerFormField = GameField | 'gameAccountId' | 'introduction' | 'screenshots' | 'cover' | 'coverIntro' | 'voice'
  | 'serviceName' | 'serviceDescription' | 'unit' | 'price' | 'rules';
export type PlayerFormError = { field: PlayerFormField; message: MessageKey; values?: Record<string, string | number> };

/** The checks the server also makes, so the common mistakes are shown before sending. */
export function checkPlayerForm(form: PlayerGameForm, policy: PlayerGamePolicy, type: PlayerApplicationType): PlayerFormError | null {
  for (const rule of policy.fields) {
    if (rule.visible && rule.required && !form.details[rule.field].trim()) return { field: rule.field, message: 'player.error.required' };
  }
  const intro = form.details.introduction.trim().length;
  if (intro < PLAYER_INTRO_MIN || intro > PLAYER_INTRO_MAX) {
    return { field: 'introduction', message: 'player.error.intro', values: { min: PLAYER_INTRO_MIN, max: PLAYER_INTRO_MAX } };
  }
  if (policy.screenshotRequired && !form.screenshotKeys.length) return { field: 'screenshots', message: 'player.error.screenshot' };
  if (!form.coverImageKey) return { field: 'cover', message: 'player.error.cover' };
  const caption = form.coverIntro.trim().length;
  if (caption < PLAYER_COVER_INTRO_MIN || caption > PLAYER_COVER_INTRO_MAX) {
    return { field: 'coverIntro', message: 'player.error.coverIntro', values: { max: PLAYER_COVER_INTRO_MAX } };
  }
  if (policy.voiceGreetingRequired && !form.voice) return { field: 'voice', message: 'voice.error.required' };
  if (type !== 'EDIT_GAME_PROFILE') {
    if (!form.service.name.trim()) return { field: 'serviceName', message: 'player.error.required' };
    if (!form.service.description.trim()) return { field: 'serviceDescription', message: 'player.error.required' };
    if (!form.service.unit) return { field: 'unit', message: 'player.error.required' };
    const range = playerPriceRange(policy, form.service.unit);
    const price = Number(form.service.price);
    if (!form.service.price.trim() || !Number.isFinite(price) || price <= 0 || (range && (price < range.minCoins || price > range.maxCoins))) {
      return { field: 'price', message: 'player.error.price', values: { min: range?.minCoins ?? 1, max: range?.maxCoins ?? '∞' } };
    }
  }
  if (!form.rulesAccepted) return { field: 'rules', message: 'player.error.rules' };
  return null;
}

export const playerPriceRange = (policy: PlayerGamePolicy, unit: ServiceUnit) =>
  policy.priceRanges.find(range => range.unit === unit && range.enabled) ?? null;

/** The submit body. A restored draft must be named with its version, or the server refuses it. */
export function playerSubmitInput(form: PlayerGameForm, context: {
  type: Extract<PlayerApplicationType, 'FIRST_PLAYER' | 'ADD_GAME' | 'EDIT_GAME_PROFILE'>;
  gameId: string;
  policy: PlayerGamePolicy;
  draft: PlayerDraftDetail | null;
  rulesVersion: string;
}): PlayerApplicationSubmitInput {
  const optional = (value: string) => value.trim() || undefined;
  const d = form.details;
  return {
    type: context.type,
    gameId: context.gameId,
    ...(context.draft ? { draftId: context.draft.draftId, draftVersion: context.draft.version } : {}),
    policyVersion: context.policy.policyVersion,
    rulesVersion: context.rulesVersion,
    rulesAccepted: true,
    gameDetails: {
      gameAccountId: optional(d.gameAccountId), rank: optional(d.rank), server: optional(d.server), role: optional(d.role),
      platform: optional(d.platform), style: optional(d.style), introduction: d.introduction.trim(),
      screenshotKeys: form.screenshotKeys,
    },
    presentation: { coverImageKey: form.coverImageKey, coverIntro: form.coverIntro.trim(),
      voiceGreeting: form.voice ? { audioKey: form.voice.audioKey, durationSec: form.voice.durationSec } : null },
    ...(context.type !== 'EDIT_GAME_PROFILE' ? {
      services: [{ name: form.service.name.trim(), description: form.service.description.trim(),
        unit: form.service.unit as ServiceUnit, unitPrice: Number(form.service.price) }],
    } : {}),
  };
}
