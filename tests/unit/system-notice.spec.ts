import { describe, expect, it } from 'vitest';
import { AGENCY_NOTIFICATION_KINDS, type AgencyEntry } from '@shared/agency';
import type { SystemFeedItem } from '@shared/tickets';
import { agencyEn, agencyAr, agencyTr } from '../../client/i18n/agencyMessages';
import {
  agencyNoticeTarget, playerResultTarget, playerSubmittedTarget,
} from '../../client/original/notifications/systemNotice';

const entry = (role: AgencyEntry['role'], agencyId: string | null, leave = false) => ({
  role,
  agency: agencyId ? { id: agencyId } : null,
  leaveRequest: leave ? {} : null,
}) as unknown as AgencyEntry;

const notice = (kind: SystemFeedItem['kind'], agencyId = 'ag1'): SystemFeedItem => ({
  id: 'n1', kind, timestamp: 1, read: false,
  agency: { kind: kind as never, agencyId, agencyName: 'Falcons', entityId: 'e1', version: 1, dedupeKey: 'd' },
  playerApplication: { applicationId: 'pa1', version: 1, agencyId, dedupeKey: 'd' },
});

describe('system notices', () => {
  it('has a title for every agency and player notice in all three languages', () => {
    const kinds = [...AGENCY_NOTIFICATION_KINDS, 'PLAYER_APPLICATION_SUBMITTED', 'PLAYER_APPLICATION_APPROVED', 'PLAYER_APPLICATION_REJECTED'];
    for (const dict of [agencyEn, agencyAr, agencyTr] as Record<string, string>[]) {
      for (const kind of kinds) expect(dict[`agency.notice.${kind}`], kind).toBeTruthy();
      expect(dict['agency.notice.noAccess']).toBeTruthy();
    }
  });

  it('opens the owner queues on the right tab only for the current owner', () => {
    const owner = entry('OWNER', 'ag1');
    expect(agencyNoticeTarget(notice('AGENCY_JOIN_REQUEST_RECEIVED'), owner)).toEqual({ kind: 'open', view: 'AGENCY_APPLICATIONS', reviewTab: 'JOIN' });
    expect(agencyNoticeTarget(notice('AGENCY_LEAVE_REQUEST_RECEIVED'), owner)).toEqual({ kind: 'open', view: 'AGENCY_APPLICATIONS', reviewTab: 'LEAVE' });
    expect(agencyNoticeTarget(notice('AGENCY_INVITATION_ACCEPTED'), owner)).toEqual({ kind: 'open', view: 'AGENCY_INVITATIONS' });
    expect(agencyNoticeTarget(notice('AGENCY_PROFILE_CHANGE_REJECTED'), owner)).toEqual({ kind: 'open', view: 'AGENCY_EDIT' });
    expect(playerSubmittedTarget(notice('PLAYER_APPLICATION_SUBMITTED'), owner)).toEqual({ kind: 'open', view: 'AGENCY_APPLICATIONS', reviewTab: 'PLAYER' });
  });

  it('says only "no permission" after ownership moved or the agency is gone', () => {
    for (const now of [entry('MEMBER', 'ag1'), entry('OWNER', 'ag2'), entry('NONE', null)]) {
      expect(agencyNoticeTarget(notice('AGENCY_JOIN_REQUEST_RECEIVED'), now)).toEqual({ kind: 'noAccess' });
      expect(playerSubmittedTarget(notice('PLAYER_APPLICATION_SUBMITTED'), now)).toEqual({ kind: 'noAccess' });
    }
  });

  it('sends results about the reader to their own pages', () => {
    const none = entry('NONE', null);
    expect(agencyNoticeTarget(notice('AGENCY_INVITATION_RECEIVED'), none)).toEqual({ kind: 'open', view: 'AGENCY_MY_INVITATIONS' });
    expect(agencyNoticeTarget(notice('AGENCY_JOIN_REJECTED'), none)).toEqual({ kind: 'open', view: 'AGENCY_MY_APPLICATIONS' });
    expect(agencyNoticeTarget(notice('AGENCY_DISSOLVED'), none)).toEqual({ kind: 'open', view: 'AGENCY_CENTER' });
    expect(agencyNoticeTarget(notice('AGENCY_LEAVE_OWNER_REJECTED'), entry('MEMBER', 'ag1', true))).toEqual({ kind: 'open', view: 'AGENCY_LEAVE' });
    expect(agencyNoticeTarget(notice('AGENCY_LEAVE_OWNER_REJECTED'), none)).toEqual({ kind: 'open', view: 'AGENCY_CENTER' });
    expect(playerResultTarget({ type: 'FIRST_PLAYER', status: 'REJECTED' })).toEqual({ kind: 'open', view: 'APPLY_PLAYER' });
    expect(playerResultTarget({ type: 'ADD_GAME', status: 'APPROVED' })).toEqual({ kind: 'open', view: 'PLAYER_SERVICES' });
  });
});
