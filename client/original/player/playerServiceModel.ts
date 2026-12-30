import { CONTENT_WORDLIST_BLOCKED_CODE } from '@shared/moderation';
import {
  PLAYER_APPLICATION_ERROR_CODES as E,
  PLAYER_SERVICE_DESC_MAX,
  PLAYER_SERVICE_DESC_MIN,
  PLAYER_SERVICE_NAME_MAX,
  PLAYER_SERVICE_NAME_MIN,
  type PlayerGamePolicy,
  type PlayerServiceItem,
  type PlayerServicePatchInput,
} from '@shared/playerApplications';
import type { ServiceUnit } from '@shared/serviceUnits';
import type { MessageKey } from '../../i18n/messages';
import { AgencyApiError } from '../../services/agencyApi';
import { playerPriceRange } from './playerApplicationModel';

export type ServiceForm = { name: string; description: string; unit: ServiceUnit | ''; price: string };
export type ServiceField = 'name' | 'description' | 'unit' | 'price';
export type ServiceFormError = { field: ServiceField; message: MessageKey; values?: Record<string, string | number> };

export const serviceFormFrom = (service: PlayerServiceItem | null): ServiceForm => service
  ? { name: service.name, description: service.description, unit: service.unit, price: String(service.unitPrice) }
  : { name: '', description: '', unit: '', price: '' };

/** The checks the server also makes, so the common mistakes are shown before sending. */
export function checkServiceForm(form: ServiceForm, policy: PlayerGamePolicy): ServiceFormError | null {
  const name = form.name.trim().length;
  if (name < PLAYER_SERVICE_NAME_MIN || name > PLAYER_SERVICE_NAME_MAX) return { field: 'name', message: 'player.error.required' };
  const description = form.description.trim().length;
  if (description < PLAYER_SERVICE_DESC_MIN || description > PLAYER_SERVICE_DESC_MAX) return { field: 'description', message: 'player.error.required' };
  if (!form.unit) return { field: 'unit', message: 'player.error.required' };
  const range = playerPriceRange(policy, form.unit);
  const price = Number(form.price);
  if (!form.price.trim() || !Number.isFinite(price) || price <= 0 || (range && (price < range.minCoins || price > range.maxCoins))) {
    return { field: 'price', message: 'player.error.price', values: { min: range?.minCoins ?? 1, max: range?.maxCoins ?? '∞' } };
  }
  return null;
}

/** Only what changed is sent; the policy version is sent whenever the price or unit is checked again. */
export function servicePatch(form: ServiceForm, before: PlayerServiceItem, policy: PlayerGamePolicy): PlayerServicePatchInput | null {
  const patch: PlayerServicePatchInput = {};
  if (form.name.trim() !== before.name) patch.name = form.name.trim();
  if (form.description.trim() !== before.description) patch.description = form.description.trim();
  if (form.unit && form.unit !== before.unit) patch.unit = form.unit;
  if (Number(form.price) !== before.unitPrice) patch.unitPrice = Number(form.price);
  if (!Object.keys(patch).length) return null;
  return { ...patch, policyVersion: policy.policyVersion };
}

export type ServiceFailure =
  | { kind: 'field'; field: ServiceField; message: MessageKey }
  | { kind: 'reload'; message: MessageKey }
  | { kind: 'message'; message: MessageKey };

const FIELDS: Record<string, ServiceField> = { name: 'name', description: 'description', unit: 'unit', unitPrice: 'price' };

/** How a failed service write is shown: next to a field, by reloading, or as a message. */
export function classifyServiceFailure(error: unknown): ServiceFailure {
  if (!(error instanceof AgencyApiError) || error.status === 0) return { kind: 'message', message: 'player.error.network' };
  switch (error.code) {
    case E.POLICY_VERSION_STALE: return { kind: 'reload', message: 'player.error.stale' };
    case E.SERVICE_LIMIT_REACHED: return { kind: 'reload', message: 'player.service.limitReached' };
    case E.LAST_SERVICE_REQUIRED: return { kind: 'message', message: 'player.service.lastRequired' };
    case E.SERVICE_NOT_FOUND:
    case E.GAME_NOT_FOUND: return { kind: 'reload', message: 'player.service.gone' };
    case E.SUSPENDED: return { kind: 'message', message: 'player.error.suspended' };
  }
  if (error.code === CONTENT_WORDLIST_BLOCKED_CODE) {
    const field = error.field && FIELDS[error.field];
    return field ? { kind: 'field', field, message: 'player.error.wordlist' } : { kind: 'message', message: 'player.error.wordlistAny' };
  }
  if (error.status === 422 && error.field && FIELDS[error.field]) {
    const field = FIELDS[error.field];
    return { kind: 'field', field, message: field === 'price' ? 'player.service.priceRejected' : 'player.error.field' };
  }
  return { kind: 'message', message: 'player.error.network' };
}
