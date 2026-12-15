import type { AgencyEntry, AgencyField } from '@shared/agency';
import { AgencyApiError } from '../../services/agencyApi';
import { intlLocale } from '../../i18n/format';
import type { Locale } from '../../i18n/locale';
import type { AgencyMessageKey } from '../../i18n/agencyMessages';

/**
 * What the non-member home shows (PRD §5.2.1). The five states are not exclusive: a user in
 * cooldown can still hold invitations, so each one is a flag and the page renders what applies.
 */
export type NonMemberState = {
  cooldown: boolean;
  creationPending: boolean;
  joinPending: boolean;
  invited: boolean;
  canCreate: boolean;
  canApply: boolean;
  canAcceptInvitation: boolean;
  /** Why creating, applying or accepting is closed; null when the server gave no known reason. */
  blockedBy: 'COOLDOWN' | 'CREATION_PENDING' | null;
};

export function nonMemberState(entry: AgencyEntry, now: number): NonMemberState {
  const latest = entry.latestApplication;
  const pending = latest?.status === 'PENDING_REVIEW' ? latest.type : null;
  const cooldown = entry.cooldownUntil !== null && entry.cooldownUntil > now;
  const allowed = (action: AgencyEntry['allowedActions'][number]) => entry.allowedActions.includes(action);
  // The server's list decides; the cooldown clock only ever closes an action, never opens one.
  const canCreate = allowed('CREATE_AGENCY') && !cooldown;
  const canApply = allowed('APPLY_JOIN') && !cooldown;
  const canAcceptInvitation = allowed('ACCEPT_INVITATION') && !cooldown;
  return {
    cooldown,
    creationPending: pending === 'CREATE_AGENCY',
    joinPending: pending === 'JOIN_AGENCY',
    invited: entry.pendingInvitations.count > 0,
    canCreate,
    canApply,
    canAcceptInvitation,
    blockedBy: cooldown ? 'COOLDOWN' : pending === 'CREATE_AGENCY' && !(canApply && canAcceptInvitation) ? 'CREATION_PENDING' : null,
  };
}

/** Whole days, hours and minutes until `until`; null once it has passed. */
export function remainingParts(until: number, now: number): { days: number; hours: number; minutes: number } | null {
  const left = until - now;
  if (!(left > 0)) return null;
  const minutes = Math.ceil(left / 60_000);
  return { days: Math.floor(minutes / 1440), hours: Math.floor((minutes % 1440) / 60), minutes: minutes % 60 };
}

/** "6 days, 3 hours": the two largest units, with each language's own plural forms. */
export function formatRemaining(until: number, now: number, locale: Locale): string | null {
  const parts = remainingParts(until, now);
  if (!parts) return null;
  const tag = intlLocale(locale);
  const unit = (value: number, name: 'day' | 'hour' | 'minute') =>
    new Intl.NumberFormat(tag, { style: 'unit', unit: name, unitDisplay: 'long' }).format(value);
  const shown = parts.days > 0
    ? [unit(parts.days, 'day'), ...(parts.hours > 0 ? [unit(parts.hours, 'hour')] : [])]
    : parts.hours > 0
    ? [unit(parts.hours, 'hour'), ...(parts.minutes > 0 ? [unit(parts.minutes, 'minute')] : [])]
    : [unit(parts.minutes, 'minute')];
  return new Intl.ListFormat(tag, { style: 'long', type: 'unit' }).format(shown);
}

/** How a page reacts to a failed write (joint note §5.2). */
export type AgencyFailure =
  | { kind: 'field'; field: AgencyField; message: AgencyMessageKey }
  | { kind: 'conflict'; message: AgencyMessageKey }
  | { kind: 'forbidden'; message: AgencyMessageKey }
  | { kind: 'retry'; message: AgencyMessageKey };

/** DRAFT codes: the specific reasons a 409 can carry. Unknown codes fall back to the general line. */
const conflictCopy: Record<string, AgencyMessageKey> = {
  AGENCY_ALREADY_MEMBER: 'agency.error.alreadyMember',
  AGENCY_COOLDOWN_ACTIVE: 'agency.error.cooldown',
  AGENCY_REQUEST_ALREADY_DECIDED: 'agency.error.alreadyDecided',
  AGENCY_INVITATION_UNAVAILABLE: 'agency.error.invitationUnavailable',
  AGENCY_JOIN_REQUEST_EXISTS: 'agency.error.joinRequestExists',
  AGENCY_MEMBER_GONE: 'agency.error.memberGone',
};

const fieldCopy: Record<AgencyField, AgencyMessageKey> = {
  name: 'agency.error.fieldName',
  cover: 'agency.error.fieldCover',
  intro: 'agency.error.fieldIntro',
  reason: 'agency.error.fieldReason',
  note: 'agency.error.fieldNote',
  reasonCode: 'agency.error.fieldReasonCode',
  userId: 'agency.error.fieldUserId',
  q: 'agency.error.fieldQuery',
};

export function classifyAgencyFailure(error: unknown): AgencyFailure {
  const status = error instanceof AgencyApiError ? error.status : 0;
  const code = error instanceof AgencyApiError ? error.code : '';
  if (status === 401 || status === 403) return { kind: 'forbidden', message: 'agency.error.forbidden' };
  if (status === 409) return { kind: 'conflict', message: conflictCopy[code] ?? 'agency.error.conflict' };
  // Older official routes answer 400 for the same validation failures (joint note §5.2).
  if ((status === 422 || status === 400) && error instanceof AgencyApiError && error.field && fieldCopy[error.field]) {
    return { kind: 'field', field: error.field, message: fieldCopy[error.field] };
  }
  return { kind: 'retry', message: 'agency.error.generic' };
}
