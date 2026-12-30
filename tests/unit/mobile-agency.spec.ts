import { describe, expect, it } from 'vitest';
import { agencyErrorKey, agencyText, formatRemaining, leaveLine, nonMemberState } from '../../mobile/src/lib/agency';
import { MobileApiError } from '../../mobile/src/lib/client';
import { formatDuration } from '../../mobile/src/lib/locale';
import type { AgencyEntry, AgencyLeaveRequest } from '../../shared/agency';

const entry = (patch: Partial<AgencyEntry>): AgencyEntry => ({ role: 'NONE', region: 'ar', allowedActions: ['CREATE_AGENCY', 'APPLY_JOIN', 'ACCEPT_INVITATION'], cooldownUntil: null,
  leaveCooldownDays: 7, agency: null, membership: null, latestApplication: null, pendingInvitations: { count: 0, latest: null }, leaveRequest: null, owner: null, ...patch });

describe('mobile agency', () => {
  it('lets the server list decide and the cooldown only close actions', () => {
    expect(nonMemberState(entry({}), 1000)).toMatchObject({ canCreate: true, canApply: true, canAcceptInvitation: true, blockedBy: null });
    expect(nonMemberState(entry({ cooldownUntil: 2000 }), 1000)).toMatchObject({ cooldown: true, canCreate: false, canApply: false, blockedBy: 'COOLDOWN' });
    expect(nonMemberState(entry({ cooldownUntil: 500 }), 1000)).toMatchObject({ cooldown: false, canApply: true });
    expect(nonMemberState(entry({ region: null, allowedActions: [] }), 1000).blockedBy).toBe('REGION_UNPLACED');
    expect(nonMemberState(entry({ allowedActions: [], latestApplication: { type: 'CREATE_AGENCY', status: 'PENDING_REVIEW' } as AgencyEntry['latestApplication'] }), 1000).blockedBy).toBe('CREATION_PENDING');
  });

  it('maps failures to sentences and never to a code', () => {
    expect(agencyErrorKey(new MobileApiError('AGENCY_FORBIDDEN', 403))).toBe('agency.error.forbidden');
    expect(agencyErrorKey(new MobileApiError('AGENCY_ALREADY_MEMBER', 409))).toBe('agency.error.alreadyMember');
    expect(agencyErrorKey(new MobileApiError('AGENCY_VERSION_CONFLICT', 409))).toBe('agency.error.conflict');
    expect(agencyErrorKey(new MobileApiError('AGENCY_INVITEE_NOT_FOUND', 404))).toBe('agency.invite.notFound');
    expect(agencyErrorKey(new MobileApiError('API_NETWORK'))).toBe('agency.error.generic');
    for (const locale of ['en', 'ar', 'tr'] as const) expect(agencyText(locale, 'agency.error.generic')).not.toMatch(/AGENCY_|agency\./);
  });

  it('fills the slots of the shared web copy', () => {
    expect(agencyText('en', 'agency.leave.ruleCooldown', { duration: '7 days' })).toBe('After you leave, you cannot create or join an agency for 7 days.');
  });

  it('writes durations with each language’s plural forms', () => {
    expect([1, 2, 7].map(value => formatDuration('en', value, 'day'))).toEqual(['1 day', '2 days', '7 days']);
    expect(formatDuration('tr', 7, 'day')).toBe('7 gün');
    expect([1, 2].map(value => formatDuration('ar', value, 'day'))).toEqual(['يوم واحد', 'يومان']);
    expect(formatDuration('ar', 7, 'day')).toMatch(/ أيام$/);
    expect(formatDuration('ar', 30, 'day')).toMatch(/ يومًا$/);
    expect(formatRemaining(1000 + (6 * 1440 + 3 * 60) * 60_000, 1000, 'en')).toBe('6 days, 3 hours');
    expect(formatRemaining(1000 + 5 * 60_000, 1000, 'en')).toBe('5 minutes');
    expect(formatRemaining(500, 1000, 'en')).toBeNull();
  });

  it('says who decides next on a leave request', () => {
    const leave = (patch: Partial<AgencyLeaveRequest>) => ({ status: 'WAITING_OWNER', escalation: null, ...patch }) as AgencyLeaveRequest;
    expect(leaveLine(leave({}))).toBe('agency.leave.ownerDeadline');
    expect(leaveLine(leave({ status: 'OWNER_REJECTED' }))).toBe('agency.leave.ownerRejectedLine');
    expect(leaveLine(leave({ status: 'WAITING_PLATFORM', escalation: 'OWNER_TIMEOUT' }))).toBe('agency.leave.platformAfterTimeout');
    expect(leaveLine(leave({ status: 'WAITING_PLATFORM', escalation: 'APPEAL' }))).toBe('agency.leave.platformAfterAppeal');
  });
});

it('sends a trimmed agency profile and a cover only when a new one was uploaded', async () => {
  const { agencyProfileInput } = await import('../../mobile/src/lib/agency');
  expect(agencyProfileInput(' Desert Falcons ', ' Evening squad ')).toEqual({ name: 'Desert Falcons', intro: 'Evening squad' });
  expect(agencyProfileInput('A B', '', 'uploads/x/cover.jpg')).toEqual({ name: 'A B', intro: '', coverKey: 'uploads/x/cover.jpg' });
});
