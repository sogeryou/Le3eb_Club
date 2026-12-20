import type { AgencyEntry, AgencyNotificationKind } from '@shared/agency';
import { isAgencyNotificationKind } from '@shared/agency';
import type { SystemFeedItem } from '@shared/tickets';
import type { PlayerApplicationDetail } from '@shared/playerApplications';
import type { View } from '../../router/routes';

export type ReviewTab = 'JOIN' | 'PLAYER' | 'LEAVE';

/** Where an agency or player notice leads, decided from the state read when it is opened. */
export type NoticeTarget =
  | { kind: 'open'; view: View; reviewTab?: ReviewTab }
  | { kind: 'noAccess' };

const PLAYER_KINDS = ['PLAYER_APPLICATION_SUBMITTED', 'PLAYER_APPLICATION_APPROVED', 'PLAYER_APPLICATION_REJECTED'] as const;
export type PlayerNoticeKind = (typeof PLAYER_KINDS)[number];
export const isPlayerNoticeKind = (kind: string): kind is PlayerNoticeKind =>
  (PLAYER_KINDS as readonly string[]).includes(kind);

/** Notices about the agency's own queues and settings: only its current owner may follow them. */
const OWNER_TARGETS: Partial<Record<AgencyNotificationKind, { view: View; reviewTab?: ReviewTab }>> = {
  AGENCY_JOIN_REQUEST_RECEIVED: { view: 'AGENCY_APPLICATIONS', reviewTab: 'JOIN' },
  AGENCY_LEAVE_REQUEST_RECEIVED: { view: 'AGENCY_APPLICATIONS', reviewTab: 'LEAVE' },
  AGENCY_INVITATION_ACCEPTED: { view: 'AGENCY_INVITATIONS' },
  AGENCY_INVITATION_DECLINED: { view: 'AGENCY_INVITATIONS' },
  AGENCY_PROFILE_CHANGE_APPROVED: { view: 'AGENCY_EDIT' },
  AGENCY_PROFILE_CHANGE_REJECTED: { view: 'AGENCY_EDIT' },
  AGENCY_COMMISSION_PAID: { view: 'AGENCY_CENTER' },
};

/** A member's own leave request, still open with this agency. */
const MEMBER_LEAVE_KINDS: AgencyNotificationKind[] = [
  'AGENCY_LEAVE_OWNER_APPROVED', 'AGENCY_LEAVE_OWNER_REJECTED',
  'AGENCY_LEAVE_ESCALATED_TIMEOUT', 'AGENCY_LEAVE_ESCALATED_APPEAL', 'AGENCY_LEAVE_PLATFORM_REJECTED',
];

const ownsAgency = (entry: AgencyEntry, agencyId: string | undefined) =>
  entry.role === 'OWNER' && Boolean(agencyId) && entry.agency?.id === agencyId;

/**
 * Agency notices, checked against the entry read just now. A notice about an agency the reader
 * no longer owns (transferred, dissolved, removed) says only that they have no permission.
 * Results about the reader themselves open their own pages, which always re-read.
 */
export function agencyNoticeTarget(item: SystemFeedItem, entry: AgencyEntry): NoticeTarget {
  if (!isAgencyNotificationKind(item.kind)) return { kind: 'noAccess' };
  const kind = item.kind as AgencyNotificationKind;
  const agencyId = item.agency?.agencyId;
  const owner = OWNER_TARGETS[kind];
  if (owner) return ownsAgency(entry, agencyId) ? { kind: 'open', ...owner } : { kind: 'noAccess' };
  if (kind === 'AGENCY_INVITATION_RECEIVED') return { kind: 'open', view: 'AGENCY_MY_INVITATIONS' };
  if (kind === 'AGENCY_CREATE_REJECTED' || kind === 'AGENCY_JOIN_REJECTED') return { kind: 'open', view: 'AGENCY_MY_APPLICATIONS' };
  if (MEMBER_LEAVE_KINDS.includes(kind)) {
    const stillMember = entry.role === 'MEMBER' && entry.agency?.id === agencyId && entry.leaveRequest !== null;
    return { kind: 'open', view: stillMember ? 'AGENCY_LEAVE' : 'AGENCY_CENTER' };
  }
  return { kind: 'open', view: 'AGENCY_CENTER' };
}

/** The owner's player review notice: only while they still own the agency it was sent for. */
export function playerSubmittedTarget(item: SystemFeedItem, entry: AgencyEntry): NoticeTarget {
  return ownsAgency(entry, item.playerApplication?.agencyId)
    ? { kind: 'open', view: 'AGENCY_APPLICATIONS', reviewTab: 'PLAYER' }
    : { kind: 'noAccess' };
}

/** The applicant's result: a refused first application starts over on Become a Player. */
export function playerResultTarget(detail: Pick<PlayerApplicationDetail, 'type' | 'status'>): NoticeTarget {
  return detail.type === 'FIRST_PLAYER' && detail.status !== 'APPROVED'
    ? { kind: 'open', view: 'APPLY_PLAYER' }
    : { kind: 'open', view: 'PLAYER_SERVICES' };
}
