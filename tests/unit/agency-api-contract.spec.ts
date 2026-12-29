import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ZodTypeAny } from 'zod';
import {
  AGENCY_API_ROUTES,
  AGENCY_ERROR_CODES,
  AGENCY_IDEMPOTENCY_HEADER,
  AgencyCreateApplicationSchema,
  AgencyDecisionInputSchema,
  AgencyEntrySchema,
  AgencyIdempotencyKeySchema,
  AgencyInvitationCreateInputSchema,
  AgencyInvitationRespondInputSchema,
  AgencyInvitationRevokeInputSchema,
  AgencyInvitationSchema,
  AgencyJoinRequestSchema,
  AgencyLeaveAppealInputSchema,
  AgencyLeaveCreateInputSchema,
  AgencyLeaveRequestSchema,
  AgencyMemberSchema,
  AgencyPlayerApplicationSchema,
  AgencyProfileChangeSchema,
  AgencyProfileInputSchema,
  AgencyResubmitCreationInputSchema,
  AgencySearchQuerySchema,
  AgencySearchResultSchema,
  AgencySummarySchema,
  AgencyWithdrawInputSchema,
  PLAYER_APPLICATION_API_ROUTES,
  PlayerApplicationDecisionInputSchema,
  PlayerApplicationDetailSchema,
} from '../../shared/agency';
import { AgencyApiError, agencyApi } from '../../client/services/agencyApi';
import {
  creationApplication, desertFalcons, emptyEntry, invitation, joinRequest, leaveRequest, memberEntry, memberList, nightOwls, nightOwlsTwin,
  ownerEntry, ownerMemberList, ownerQueues, people, playerApplicationDetail, profileChange, searchResult,
} from '../helpers/agencyMock';

/** Every route the client calls for JSON. A cover is an image: it is read by an <img> or by PrivateImage, not by agencyApi. */
type RouteName = Exclude<keyof typeof AGENCY_API_ROUTES, 'getCover'>;
type Sent = { method: string; path: string; query: URLSearchParams; headers: Headers; body: unknown };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Replaces fetch, records what the client sent, and answers with `answer`. */
function capture(answer: () => Response | Promise<Response> = () => json({})) {
  const sent: Sent[] = [];
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const url = new URL(input, 'http://app.test');
    sent.push({
      method: init.method ?? 'GET', path: url.pathname, query: url.searchParams, headers: new Headers(init.headers),
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    return answer();
  });
  return sent;
}

afterEach(() => { vi.unstubAllGlobals(); });

/** One call per route of the contract, with the body schema its write must satisfy. */
const cases: Record<RouteName, { call: () => Promise<unknown>; path: string; input?: ZodTypeAny }> = {
  entry: { call: () => agencyApi.entry('t'), path: '/api/agencies/me' },
  search: { call: () => agencyApi.search('t', 'Night Owls', '20'), path: '/api/agencies/search' },
  myApplications: { call: () => agencyApi.myApplications('t'), path: '/api/agencies/me/applications' },
  myInvitations: { call: () => agencyApi.myInvitations('t'), path: '/api/agencies/me/invitations' },
  submitCreation: { call: () => agencyApi.submitCreation('t', { name: 'Riyadh Legends', intro: '' }), path: '/api/agencies/applications', input: AgencyProfileInputSchema },
  resubmitCreation: {
    call: () => agencyApi.resubmitCreation('t', 'app 1', 2, { name: 'Riyadh Legends', intro: 'Hello', coverKey: 'agency/c.png' }),
    path: '/api/agencies/applications/app%201', input: AgencyResubmitCreationInputSchema,
  },
  withdrawCreation: { call: () => agencyApi.withdrawCreation('t', 'app_1', 1), path: '/api/agencies/applications/app_1/withdraw', input: AgencyWithdrawInputSchema },
  applyToJoin: { call: () => agencyApi.applyToJoin('t', 'ag_1'), path: '/api/agencies/ag_1/join-requests' },
  withdrawJoinRequest: { call: () => agencyApi.withdrawJoinRequest('t', 'app_2', 1), path: '/api/agencies/join-requests/app_2/withdraw', input: AgencyWithdrawInputSchema },
  respondToInvitation: {
    call: () => agencyApi.respondToInvitation('t', 'inv_1', 'ACCEPT', 1), path: '/api/agencies/invitations/inv_1/respond', input: AgencyInvitationRespondInputSchema,
  },
  members: { call: () => agencyApi.members('t', 'ag_1', { q: 'lin', filter: 'PLAYERS' }), path: '/api/agencies/ag_1/members' },
  removeMember: { call: () => agencyApi.removeMember('t', 'ag_1', 'm_lina'), path: '/api/agencies/ag_1/members/m_lina' },
  requestLeave: {
    call: () => agencyApi.requestLeave('t', 'ag_1', { reasonCode: 'NO_TIME', note: '' }), path: '/api/agencies/ag_1/leave-requests', input: AgencyLeaveCreateInputSchema,
  },
  withdrawLeave: { call: () => agencyApi.withdrawLeave('t', 'leave_1', 1), path: '/api/agencies/leave-requests/leave_1/withdraw', input: AgencyWithdrawInputSchema },
  appealLeave: { call: () => agencyApi.appealLeave('t', 'leave_1', 2), path: '/api/agencies/leave-requests/leave_1/appeal', input: AgencyLeaveAppealInputSchema },
  joinRequests: { call: () => agencyApi.joinRequests('t', 'ag_1'), path: '/api/agencies/ag_1/join-requests' },
  decideJoinRequest: {
    call: () => agencyApi.decideJoinRequest('t', 'app_2', { action: 'REJECT', expectedVersion: 1, reason: 'Full' }),
    path: '/api/agencies/join-requests/app_2/decision', input: AgencyDecisionInputSchema,
  },
  playerApplications: { call: () => agencyApi.playerApplications('t', 'ag_1'), path: '/api/agencies/ag_1/player-applications' },
  decidePlayerApplication: {
    call: () => agencyApi.decidePlayerApplication('t', 'A17', { action: 'APPROVE', expectedVersion: 3 }),
    path: '/api/player/applications/A17/decision', input: PlayerApplicationDecisionInputSchema,
  },
  leaveRequests: { call: () => agencyApi.leaveRequests('t', 'ag_1'), path: '/api/agencies/ag_1/leave-requests' },
  decideLeaveRequest: {
    call: () => agencyApi.decideLeaveRequest('t', 'leave_1', { action: 'APPROVE', expectedVersion: 1 }),
    path: '/api/agencies/leave-requests/leave_1/decision', input: AgencyDecisionInputSchema,
  },
  invitations: { call: () => agencyApi.invitations('t', 'ag_1'), path: '/api/agencies/ag_1/invitations' },
  findInvitee: { call: () => agencyApi.findInvitee('t', 'ag_1', 'U100671'), path: '/api/agencies/ag_1/invitees/U100671' },
  invite: { call: () => agencyApi.invite('t', 'ag_1', 'U100671'), path: '/api/agencies/ag_1/invitations', input: AgencyInvitationCreateInputSchema },
  revokeInvitation: { call: () => agencyApi.revokeInvitation('t', 'inv_1', 1), path: '/api/agencies/invitations/inv_1/revoke', input: AgencyInvitationRevokeInputSchema },
  submitProfileChange: {
    call: () => agencyApi.submitProfileChange('t', 'ag_1', { name: 'Night Owls Arabia', intro: 'Evenings.' }), path: '/api/agencies/ag_1/profile-changes', input: AgencyProfileInputSchema,
  },
};

describe('agency client requests follow the shared contract', () => {
  it('has a case for every route but the cover image', () => {
    expect(Object.keys(cases).sort()).toEqual(Object.keys(AGENCY_API_ROUTES).filter(name => name !== 'getCover').sort());
  });

  for (const name of Object.keys(cases) as RouteName[]) {
    it(`${name}: method, path, idempotency key and body`, async () => {
      const route = AGENCY_API_ROUTES[name];
      const sent = capture(() => route.method === 'DELETE' ? new Response(null, { status: 204 }) : json({}));
      await cases[name].call();
      expect(sent).toHaveLength(1);
      const request = sent[0];
      expect(request.method).toBe(route.method);
      expect(request.path).toBe(cases[name].path);
      expect(request.path).toMatch(new RegExp('^' + route.path.replace(/:(\w+)/g, '[^/]+') + '$'));
      expect(request.headers.get('Authorization')).toBe('Bearer t');

      const key = request.headers.get(AGENCY_IDEMPOTENCY_HEADER);
      if (route.requiresIdempotencyKey) expect(AgencyIdempotencyKeySchema.safeParse(key).success, String(key)).toBe(true);
      else expect(key).toBeNull();

      const input = cases[name].input;
      if (input) expect(input.safeParse(request.body).error?.issues ?? []).toEqual([]);
      if (route.method === 'GET') expect(request.body).toBeUndefined();
    });
  }

  it('the owner reads a player application over the player contract route, as a plain read', async () => {
    const sent = capture(() => json(playerApplicationDetail()));
    const detail = await agencyApi.playerApplicationDetail('t', 'A 17');
    expect(sent.map(request => [request.method, request.path, request.headers.get('Authorization'), request.headers.get(AGENCY_IDEMPOTENCY_HEADER)]))
      .toEqual([['GET', '/api/player/applications/A%2017', 'Bearer t', null]]);
    expect(sent[0].path).toMatch(new RegExp('^' + PLAYER_APPLICATION_API_ROUTES.getApplication.path.replace(/:(\w+)/g, '[^/]+') + '$'));
    expect(PlayerApplicationDetailSchema.safeParse(detail).error?.issues ?? []).toEqual([]);
  });

  it('removing a member accepts the membership the server answers with', async () => {
    capture(() => json({ membershipId: 'm_lina', agencyId: 'ag_1', joinedAt: 1, leftAt: 2, leaveMethod: 'OWNER_REMOVED' }));
    await expect(agencyApi.removeMember('t', 'ag_1', 'm_lina')).resolves.toMatchObject({ membershipId: 'm_lina', leaveMethod: 'OWNER_REMOVED' });
  });

  it('search sends q and the cursor in the form the contract reads', async () => {
    const sent = capture();
    await agencyApi.search('t', 'Night Owls', '20');
    expect(AgencySearchQuerySchema.parse(Object.fromEntries(sent[0].query))).toEqual({ q: 'Night Owls', cursor: '20' });
    await agencyApi.search('t', '482913');
    expect(Object.fromEntries(sent[1].query)).toEqual({ q: '482913' });
  });

  it('appeal sends only the version (the note is optional), and an approval carries no reason', async () => {
    const sent = capture();
    await agencyApi.appealLeave('t', 'leave_1', 2);
    await agencyApi.decideLeaveRequest('t', 'leave_1', { action: 'APPROVE', expectedVersion: 1 });
    expect(sent.map(request => request.body)).toEqual([{ expectedVersion: 2 }, { action: 'APPROVE', expectedVersion: 1 }]);
  });
});

describe('agency client idempotency and failures', () => {
  it('a write that got no answer keeps its key for the same body; an answer or a changed body starts a new one', async () => {
    let online = false;
    const sent = capture(() => { if (!online) throw new TypeError('offline'); return json({}); });
    const write = (reason: string) => agencyApi.decideJoinRequest('t', 'app_retry', { action: 'REJECT', expectedVersion: 1, reason });
    await expect(write('Full')).rejects.toMatchObject({ status: 0, code: 'NETWORK' });
    await expect(write('Full')).rejects.toMatchObject({ status: 0 });
    await expect(write('Full for now')).rejects.toMatchObject({ status: 0 });
    online = true;
    await write('Full for now');
    await write('Full for now');
    const keys = sent.map(request => request.headers.get(AGENCY_IDEMPOTENCY_HEADER));
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[1]);
    expect(keys[3]).toBe(keys[2]);
    expect(keys[4]).not.toBe(keys[3]);
  });

  it('reads the code and the field from the contract error envelope', async () => {
    capture(() => json({ error: { code: AGENCY_ERROR_CODES.VALIDATION_FAILED, message: 'x', details: { field: 'name' } } }, 422));
    await expect(agencyApi.submitCreation('t', { name: 'Riyadh Legends', intro: '' })).rejects.toMatchObject({ status: 422, code: AGENCY_ERROR_CODES.VALIDATION_FAILED, field: 'name' });
    capture(() => json({ error: { code: AGENCY_ERROR_CODES.VERSION_CONFLICT, message: 'x', details: { currentVersion: 4 } } }, 409));
    const failure = await agencyApi.revokeInvitation('t', 'inv_1', 1).catch(error => error);
    expect(failure).toBeInstanceOf(AgencyApiError);
    expect(failure).toMatchObject({ status: 409, code: AGENCY_ERROR_CODES.VERSION_CONFLICT, field: undefined });
  });

  it('a 200 that is not JSON (a server without the routes serving the page shell) is a failure, not data', async () => {
    capture(() => new Response('<!doctype html><html></html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    await expect(agencyApi.entry('t')).rejects.toMatchObject({ status: 200, code: 'INVALID_RESPONSE' });
  });

  it('a route parameter that is missing never becomes a request', async () => {
    const sent = capture();
    expect(() => agencyApi.removeMember('t', 'ag_1', '')).toThrow(AgencyApiError);
    expect(sent).toHaveLength(0);
  });
});

describe('agency e2e fixtures fit the shared contract', () => {
  const fits = (schema: ZodTypeAny, value: unknown) => expect(schema.safeParse(value).error?.issues ?? []).toEqual([]);

  it('entries, agencies and search rows', () => {
    for (const agency of [nightOwls, nightOwlsTwin, desertFalcons]) {
      fits(AgencySummarySchema, agency);
      fits(AgencySearchResultSchema, searchResult(agency));
    }
    for (const entry of [emptyEntry(), memberEntry(), ownerEntry()]) fits(AgencyEntrySchema, entry);
    fits(AgencyEntrySchema, { ...emptyEntry(), region: null, allowedActions: [] });
    fits(AgencyEntrySchema, { ...ownerEntry(), owner: { ...ownerEntry().owner!, profileChange: profileChange({ name: 'Night Owls Arabia', coverUrl: null, intro: '' }) } });
  });

  it('applications, invitations and leave requests in every status the pages show', () => {
    for (const status of ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const) fits(AgencyCreateApplicationSchema, creationApplication(status, 'Not this cover.'));
    fits(AgencyJoinRequestSchema, joinRequest(nightOwls, people.me));
    for (const status of ['PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED', 'INVALID'] as const) {
      for (const viewer of ['INVITEE', 'OWNER'] as const) fits(AgencyInvitationSchema, invitation(nightOwls, people.me, 'inv_1', status, viewer));
    }
    for (const status of ['WAITING_OWNER', 'OWNER_REJECTED', 'WAITING_PLATFORM', 'PLATFORM_REJECTED', 'APPROVED', 'WITHDRAWN'] as const) fits(AgencyLeaveRequestSchema, leaveRequest(status));
    fits(AgencyProfileChangeSchema, profileChange({ name: 'Night Owls Arabia', coverUrl: null, intro: '' }));
  });

  it('only a pending invitation offers anything: accept and decline to the invited user, revoke to the owner', () => {
    expect(invitation(nightOwls, people.me).allowedActions).toEqual(['ACCEPT', 'DECLINE']);
    expect(invitation(nightOwls, people.me, 'inv_1', 'PENDING', 'OWNER').allowedActions).toEqual(['REVOKE']);
    expect(invitation(nightOwls, people.me, 'inv_1', 'ACCEPTED', 'OWNER').allowedActions).toEqual([]);
  });

  it('member lists and the owner queues', () => {
    for (const member of [...memberList, ...ownerMemberList]) fits(AgencyMemberSchema, member);
    const queues = ownerQueues();
    for (const row of queues.joinRequests) fits(AgencyJoinRequestSchema, row);
    for (const row of queues.playerApplications) fits(AgencyPlayerApplicationSchema, row);
    for (const row of queues.leaveRequests) fits(AgencyLeaveRequestSchema, row);
    for (const row of queues.sentInvitations) fits(AgencyInvitationSchema, row);
  });

  it('the player application an owner opens, with its private screenshot paths', () => {
    const detail = playerApplicationDetail();
    fits(PlayerApplicationDetailSchema, detail);
    // The queue row and the detail are the same application at the same version.
    expect(ownerQueues().playerApplications[0]).toMatchObject({ applicationId: detail.applicationId, version: detail.version, gameName: detail.gameName });
  });
});
