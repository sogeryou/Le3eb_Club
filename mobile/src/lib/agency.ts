import type { AgencyEntry, AgencyLeaveRequest } from '../../../shared/agency';
import { agencyAr, agencyEn, agencyTr, type AgencyMessageKey } from '../../../shared/agencyMessages';
import { MobileApiError } from './client';
import { formatDuration, type MobileLocale } from './locale';

const dictionaries = { en: agencyEn, ar: agencyAr, tr: agencyTr } as const;
/** Agency copy is the web's own catalogue, so both clients say the same thing. */
export function agencyText(locale: MobileLocale, key: AgencyMessageKey, vars: Record<string, string | number> = {}) {
  return dictionaries[locale][key].replace(/\{(\w+)\}/g, (match, name: string) => String(vars[name] ?? match));
}
export type { AgencyMessageKey };

/** The 409 reasons that have their own line; every other conflict gets the general one. */
const conflicts: Record<string, AgencyMessageKey> = {
  AGENCY_ALREADY_MEMBER: 'agency.error.alreadyMember', AGENCY_COOLDOWN_ACTIVE: 'agency.error.cooldown', AGENCY_REQUEST_ALREADY_DECIDED: 'agency.error.alreadyDecided',
  AGENCY_INVITATION_UNAVAILABLE: 'agency.error.invitationUnavailable', AGENCY_JOIN_REQUEST_EXISTS: 'agency.error.joinRequestExists', AGENCY_MEMBER_GONE: 'agency.error.memberGone',
  AGENCY_CREATION_PENDING: 'agency.blocked.creationPending', AGENCY_OWNER_CANNOT_LEAVE: 'agency.leave.ownerNotice', AGENCY_DISSOLVED: 'agency.error.dissolved',
  AGENCY_INVITATION_EXISTS: 'agency.error.invitationExists', AGENCY_REGION_MISMATCH: 'agency.error.regionMismatch', AGENCY_REGION_UNPLACED: 'agency.blocked.regionUnplaced',
  PLAYER_APPLICATION_ALREADY_DECIDED: 'agency.error.alreadyDecided', PLAYER_APPLICATION_NOT_PENDING: 'agency.error.alreadyDecided',
};
/** The sentence for a failed agency request. API codes are never shown. */
export function agencyErrorKey(error: unknown): AgencyMessageKey {
  const status = error instanceof MobileApiError ? error.status : 0;
  const code = error instanceof MobileApiError ? error.code : '';
  if (status === 401 || status === 403) return 'agency.error.forbidden';
  if (status === 404 && code === 'AGENCY_INVITEE_NOT_FOUND') return 'agency.invite.notFound';
  if (status === 409) return Object.hasOwn(conflicts, code) ? conflicts[code] : 'agency.error.conflict';
  return 'agency.error.generic';
}

export type NonMemberState = { cooldown: boolean; canCreate: boolean; canApply: boolean; canAcceptInvitation: boolean; blockedBy: 'COOLDOWN' | 'CREATION_PENDING' | 'REGION_UNPLACED' | null };
/** What a non-member may do. The server's list decides; the cooldown clock only ever closes an action. */
export function nonMemberState(entry: AgencyEntry, now: number): NonMemberState {
  const latest = entry.latestApplication;
  const pending = latest?.status === 'PENDING_REVIEW' ? latest.type : null;
  const cooldown = entry.cooldownUntil !== null && entry.cooldownUntil > now;
  const allowed = (action: AgencyEntry['allowedActions'][number]) => entry.allowedActions.includes(action);
  const canCreate = allowed('CREATE_AGENCY') && !cooldown, canApply = allowed('APPLY_JOIN') && !cooldown, canAcceptInvitation = allowed('ACCEPT_INVITATION') && !cooldown;
  return { cooldown, canCreate, canApply, canAcceptInvitation,
    blockedBy: cooldown ? 'COOLDOWN' : pending === 'CREATE_AGENCY' && !(canApply && canAcceptInvitation) ? 'CREATION_PENDING'
      : entry.region === null && !canCreate && !canApply ? 'REGION_UNPLACED' : null };
}
/** "6 days, 3 hours": the two largest units until `until`; null once it has passed. */
export function formatRemaining(until: number, now: number, locale: MobileLocale): string | null {
  const left = until - now;
  if (!(left > 0)) return null;
  const total = Math.ceil(left / 60_000);
  const parts = { day: Math.floor(total / 1440), hour: Math.floor((total % 1440) / 60), minute: total % 60 };
  const unit = (name: keyof typeof parts) => formatDuration(locale, parts[name], name);
  const shown = parts.day > 0 ? ['day' as const, ...(parts.hour > 0 ? ['hour' as const] : [])]
    : parts.hour > 0 ? ['hour' as const, ...(parts.minute > 0 ? ['minute' as const] : [])] : ['minute' as const];
  return shown.map(unit).join(locale === 'ar' ? '، ' : ', ');
}
export const applicationStatusKey = { PENDING_REVIEW: 'agency.status.pending', APPROVED: 'agency.status.approved', REJECTED: 'agency.status.rejected',
  WITHDRAWN: 'agency.status.withdrawn', EXPIRED: 'agency.status.expired' } as const satisfies Record<string, AgencyMessageKey>;
export const leaveStatusKey = { WAITING_OWNER: 'agency.leave.waitingOwner', OWNER_REJECTED: 'agency.leave.ownerRejected', WAITING_PLATFORM: 'agency.leave.waitingPlatform',
  PLATFORM_REJECTED: 'agency.leave.platformRejected', APPROVED: 'agency.leave.left', WITHDRAWN: 'agency.status.withdrawn' } as const satisfies Record<AgencyLeaveRequest['status'], AgencyMessageKey>;
export const leaveReasonKey = { NO_TIME: 'agency.leave.reason.noTime', JOIN_ANOTHER: 'agency.leave.reason.joinAnother', MANAGEMENT: 'agency.leave.reason.management',
  OTHER: 'agency.leave.reason.other' } as const satisfies Record<AgencyLeaveRequest['reasonCode'], AgencyMessageKey>;
export const invitationStatusKey = { PENDING: 'agency.invite.pending', ACCEPTED: 'agency.invite.accepted', DECLINED: 'agency.invite.declined', EXPIRED: 'agency.status.expired',
  REVOKED: 'agency.invite.revoked', INVALID: 'agency.invite.invalid' } as const satisfies Record<string, AgencyMessageKey>;
/** The line under an open leave request: who decides next, or why the member is still in. */
export function leaveLine(request: AgencyLeaveRequest): AgencyMessageKey {
  if (request.status === 'WAITING_OWNER') return 'agency.leave.ownerDeadline';
  if (request.status === 'OWNER_REJECTED') return 'agency.leave.ownerRejectedLine';
  if (request.status === 'PLATFORM_REJECTED') return 'agency.leave.platformRejectedLine';
  return request.escalation === 'APPEAL' ? 'agency.leave.platformAfterAppeal' : request.escalation === 'OWNER_TIMEOUT' ? 'agency.leave.platformAfterTimeout' : 'agency.leave.platformAfterOwner';
}

/** What the owner sends to change the agency profile. Without a new cover the current one is kept. */
export function agencyProfileInput(name: string, intro: string, coverKey?: string) {
  return { name: name.trim(), intro: intro.trim(), ...(coverKey ? { coverKey } : {}) };
}
