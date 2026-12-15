import type { Page, Route } from '@playwright/test';
import type {
  AgencyCreateApplication, AgencyEntry, AgencyInvitation, AgencyJoinRequest, AgencyLeaveRequest, AgencyMember, AgencyMyApplication,
  AgencyPerson, AgencyPlayerApplication, AgencyProfileChange, AgencySearchResult, AgencySummary,
} from '../../shared/agency';

/**
 * A browser-side stand-in for the agency backend, which does not exist yet. It answers the draft
 * routes of client/services/agencyApi.ts from an in-memory state through page.route, and moves that
 * state the way the PRD describes (apply → pending, accept → member, …), so a flow can be followed
 * across pages. It proves the pages, not the server.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Fixed clock for timestamps in fixtures, so screenshots do not change from run to run. */
export const AGENCY_NOW = Date.UTC(2026, 11, 15, 9, 0, 0);

export const people = {
  owner: { userId: 'U100200', nickname: 'Sara Al-Harbi', avatarUrl: null },
  me: { userId: 'U100917', nickname: 'Buyer One', avatarUrl: null },
  lina: { userId: 'U100318', nickname: 'Lina', avatarUrl: null },
  omar: { userId: 'U100455', nickname: 'عمر الفيصل', avatarUrl: null },
  deniz: { userId: 'U100671', nickname: 'Deniz Yıldız', avatarUrl: null },
  kai: { userId: 'U100702', nickname: 'Kai', avatarUrl: null },
} satisfies Record<string, AgencyPerson>;

export const nightOwls: AgencySummary = {
  id: 'ag_1', publicId: '482913', name: 'Night Owls', coverUrl: null,
  intro: 'Evening squads for PUBG and Valorant. Friendly voice chat, Arabic and English.',
  owner: people.owner, memberCount: 24,
};
export const nightOwlsTwin: AgencySummary = {
  id: 'ag_2', publicId: '771045', name: 'Night Owls', coverUrl: null, intro: 'Another agency with the same name.',
  owner: people.deniz, memberCount: 6,
};
export const desertFalcons: AgencySummary = {
  id: 'ag_3', publicId: '305518', name: 'صقور الصحراء', coverUrl: null, intro: 'فريق ودّي للعب المسائي.',
  owner: people.omar, memberCount: 112,
};

export function emptyEntry(): AgencyEntry {
  return {
    role: 'NONE', allowedActions: ['CREATE_AGENCY', 'APPLY_JOIN', 'ACCEPT_INVITATION'], cooldownUntil: null, leaveCooldownDays: 7,
    agency: null, membership: null, latestApplication: null, pendingInvitations: { count: 0, latest: null }, leaveRequest: null, owner: null,
  };
}

export const creationApplication = (status: AgencyCreateApplication['status'], reason?: string): AgencyCreateApplication => ({
  type: 'CREATE_AGENCY', applicationId: 'app_create_1', version: status === 'PENDING_REVIEW' ? 1 : 2, status, submittedAt: AGENCY_NOW - 3 * HOUR,
  profile: { name: 'Riyadh Legends', coverUrl: null, intro: 'A new home for Riyadh players.' },
  decision: status === 'REJECTED' ? { action: 'REJECT', source: 'PLATFORM', reason, decidedAt: AGENCY_NOW - HOUR } : null,
  allowedActions: status === 'PENDING_REVIEW' ? ['WITHDRAW'] : status === 'REJECTED' ? ['RESUBMIT'] : [],
});

export const joinRequest = (agency: AgencySummary, applicant: AgencyPerson, id = 'app_join_1'): AgencyJoinRequest => ({
  type: 'JOIN_AGENCY', applicationId: id, version: 1, status: 'PENDING_REVIEW', submittedAt: AGENCY_NOW - 5 * HOUR, expiresAt: AGENCY_NOW - 5 * HOUR + 7 * DAY,
  agency, applicant: { ...applicant, platformRole: 'USER' }, decision: null, allowedActions: ['WITHDRAW'],
});

export const invitation = (agency: AgencySummary, invitee: AgencyPerson, id = 'inv_1', status: AgencyInvitation['status'] = 'PENDING'): AgencyInvitation => ({
  invitationId: id, version: 1, status, agency, invitee, sentAt: AGENCY_NOW - DAY, expiresAt: AGENCY_NOW + 6 * DAY,
  respondedAt: status === 'PENDING' ? null : AGENCY_NOW - 2 * HOUR,
});

export const leaveRequest = (status: AgencyLeaveRequest['status'], extra: Partial<AgencyLeaveRequest> = {}): AgencyLeaveRequest => ({
  requestId: 'leave_1', version: 1, status, agencyId: nightOwls.id, agencyName: nightOwls.name,
  member: { ...people.me, platformRole: 'PLAYER' }, reasonCode: 'NO_TIME', note: 'Exams until January.',
  submittedAt: AGENCY_NOW - 6 * HOUR, ownerDeadlineAt: AGENCY_NOW - 6 * HOUR + 72 * HOUR, escalation: null,
  ownerDecision: null, platformDecision: null, leftAt: null,
  allowedActions: status === 'OWNER_REJECTED' ? ['APPEAL', 'WITHDRAW'] : status === 'WAITING_OWNER' || status === 'WAITING_PLATFORM' ? ['WITHDRAW'] : [],
  ...extra,
});

export const memberList: AgencyMember[] = [
  { ...people.owner, membershipId: 'm_owner', platformRole: 'PLAYER', isOwner: true, joinedAt: AGENCY_NOW - 90 * DAY },
  { ...people.me, membershipId: 'm_me', platformRole: 'PLAYER', isOwner: false, joinedAt: AGENCY_NOW - 20 * DAY },
  { ...people.lina, membershipId: 'm_lina', platformRole: 'USER', isOwner: false, joinedAt: AGENCY_NOW - 12 * DAY },
  { ...people.omar, membershipId: 'm_omar', platformRole: 'PLAYER', isOwner: false, joinedAt: AGENCY_NOW - 8 * DAY },
  { ...people.deniz, membershipId: 'm_deniz', platformRole: 'USER', isOwner: false, joinedAt: AGENCY_NOW - 2 * DAY },
];

export function memberEntry(): AgencyEntry {
  return {
    ...emptyEntry(), role: 'MEMBER', allowedActions: ['REQUEST_LEAVE'], agency: nightOwls,
    membership: { membershipId: 'm_me', agencyId: nightOwls.id, joinedAt: AGENCY_NOW - 20 * DAY },
  };
}

/** The member list when the signed-in test user owns Night Owls: they come first, as Owner and Player. */
export const ownerMemberList: AgencyMember[] = [
  { ...people.me, membershipId: 'm_me', platformRole: 'PLAYER', isOwner: true, joinedAt: AGENCY_NOW - 90 * DAY },
  { ...people.kai, membershipId: 'm_kai', platformRole: 'PLAYER', isOwner: false, joinedAt: AGENCY_NOW - 20 * DAY },
  ...memberList.slice(2),
];

/** The signed-in test user as owner of Night Owls. */
export function ownerEntry(): AgencyEntry {
  return {
    ...emptyEntry(), role: 'OWNER', allowedActions: [], agency: { ...nightOwls, owner: people.me },
    membership: { membershipId: 'm_me', agencyId: nightOwls.id, joinedAt: AGENCY_NOW - 90 * DAY },
    owner: { playerCount: 9, pending: { joinRequests: 2, playerApplications: 1, leaveRequests: 1 }, profileChange: null },
  };
}

export type AgencyMockState = {
  entry: AgencyEntry;
  search: AgencySearchResult[];
  myApplications: AgencyMyApplication[];
  myInvitations: AgencyInvitation[];
  members: AgencyMember[];
  joinRequests: AgencyJoinRequest[];
  playerApplications: AgencyPlayerApplication[];
  leaveRequests: AgencyLeaveRequest[];
  sentInvitations: AgencyInvitation[];
  /** Users the owner can find by public ID. */
  directory: AgencyPerson[];
};

export function ownerQueues(): Pick<AgencyMockState, 'joinRequests' | 'playerApplications' | 'leaveRequests' | 'sentInvitations'> {
  const review = <T extends { allowedActions: string[] }>(row: T): T => ({ ...row, allowedActions: ['APPROVE', 'REJECT'] });
  return {
    joinRequests: [
      review(joinRequest({ ...nightOwls, owner: people.me }, people.kai, 'app_join_kai')),
      review({ ...joinRequest({ ...nightOwls, owner: people.me }, people.omar, 'app_join_omar'), applicant: { ...people.omar, platformRole: 'PLAYER' as const } }),
    ],
    playerApplications: [{
      applicationId: 'A17', version: 3, type: 'FIRST_PLAYER', status: 'PENDING_REVIEW', gameId: 'valorant', gameName: 'Valorant',
      applicant: people.lina, submittedAt: AGENCY_NOW - 4 * HOUR, allowedActions: ['APPROVE', 'REJECT'],
    }],
    leaveRequests: [review(leaveRequest('WAITING_OWNER', { requestId: 'leave_deniz', member: { ...people.deniz, platformRole: 'USER' }, reasonCode: 'JOIN_ANOTHER', note: 'Moving to a friend’s agency.' }))],
    sentInvitations: [
      invitation({ ...nightOwls, owner: people.me }, people.kai, 'inv_kai', 'PENDING'),
      invitation({ ...nightOwls, owner: people.me }, people.lina, 'inv_lina', 'ACCEPTED'),
      invitation({ ...nightOwls, owner: people.me }, people.omar, 'inv_omar', 'DECLINED'),
      invitation({ ...nightOwls, owner: people.me }, people.deniz, 'inv_deniz', 'EXPIRED'),
    ],
  };
}

type Failure = { method: string; path: RegExp; status: number; body?: unknown; times: number };
export type AgencyCall = { method: string; path: string; body: unknown; idempotencyKey: string | null };

export async function mockAgency(page: Page, initial: Partial<AgencyMockState> = {}) {
  const state: AgencyMockState = {
    entry: emptyEntry(), search: [], myApplications: [], myInvitations: [], members: [...memberList],
    joinRequests: [], playerApplications: [], leaveRequests: [], sentInvitations: [], directory: Object.values(people),
    ...initial,
  };
  const calls: AgencyCall[] = [];
  const failures: Failure[] = [];
  let offline = false;

  const page_ = <T,>(items: T[]) => ({ items, nextCursor: null });
  const error = (route: Route, status: number, code: string, field?: string) =>
    route.fulfill({ status, json: { error: { code, message: code, ...(field ? { details: { field } } : {}) } } });
  const profileFrom = (body: { name?: string; intro?: string }) => ({ name: body.name ?? '', intro: body.intro ?? '', coverUrl: null });

  const handle = async (route: Route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const path = url.pathname;
    let body: { [key: string]: any } | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
    try { body = request.postDataJSON(); } catch { body = undefined; }
    calls.push({ method, path, body, idempotencyKey: await request.headerValue('idempotency-key') });

    if (offline) return route.abort();
    const failure = failures.find(item => item.method === method && item.path.test(path) && item.times > 0);
    if (failure) {
      failure.times -= 1;
      return route.fulfill({ status: failure.status, json: failure.body ?? { error: { code: 'HTTP_' + failure.status, message: 'mocked' } } });
    }

    const entry = state.entry;
    const match = (pattern: RegExp) => path.match(pattern);
    let found: RegExpMatchArray | null;

    if (method === 'POST' && path === '/api/uploads/signed') return route.fulfill({ json: { url: '/api/uploads/dev-put?key=cover_1', key: 'agency/cover_1.png', maxBytes: 5 * 1024 * 1024, fields: {} } });
    if (method === 'PUT' && path === '/api/uploads/dev-put') return route.fulfill({ status: 200, json: {} });

    if (method === 'GET' && path === '/api/agencies/me') return route.fulfill({ json: entry });
    if (method === 'GET' && path === '/api/agencies/search') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      return route.fulfill({ json: page_(state.search.filter(item =>
        item.publicId === q || item.name.toLowerCase().includes(q) || item.owner.userId.toLowerCase() === q)) });
    }
    if (method === 'GET' && path === '/api/agencies/me/applications') return route.fulfill({ json: page_(state.myApplications) });
    if (method === 'GET' && path === '/api/agencies/me/invitations') return route.fulfill({ json: page_(state.myInvitations.filter(item => item.status === 'PENDING')) });

    // Create an agency: submit, resubmit after a rejection, withdraw.
    if (method === 'POST' && path === '/api/agencies/applications') {
      if (!body?.name || body.name === 'Taken') return error(route, 422, 'AGENCY_NAME_INVALID', 'name');
      const created: AgencyCreateApplication = { ...creationApplication('PENDING_REVIEW'), applicationId: 'app_create_new', submittedAt: AGENCY_NOW, profile: profileFrom(body) };
      entry.latestApplication = created;
      entry.allowedActions = [];
      state.myApplications.unshift(created);
      return route.fulfill({ json: created });
    }
    if ((found = match(/^\/api\/agencies\/applications\/([^/]+)$/)) && method === 'PUT') {
      const current = entry.latestApplication;
      if (!current || current.type !== 'CREATE_AGENCY' || current.version !== body?.expectedVersion) return error(route, 409, 'AGENCY_VERSION_STALE');
      const next: AgencyCreateApplication = { ...current, status: 'PENDING_REVIEW', version: current.version + 1, submittedAt: AGENCY_NOW, profile: profileFrom(body), decision: null, allowedActions: ['WITHDRAW'] };
      entry.latestApplication = next;
      entry.allowedActions = [];
      return route.fulfill({ json: next });
    }
    if ((found = match(/^\/api\/agencies\/(applications|join-requests)\/([^/]+)\/withdraw$/)) && method === 'POST') {
      const current = entry.latestApplication;
      if (!current || current.applicationId !== found[2] || current.status !== 'PENDING_REVIEW') return error(route, 409, 'AGENCY_REQUEST_ALREADY_DECIDED');
      const next = { ...current, status: 'WITHDRAWN' as const, version: current.version + 1, allowedActions: [] };
      entry.latestApplication = next as AgencyMyApplication;
      entry.allowedActions = ['CREATE_AGENCY', 'APPLY_JOIN', 'ACCEPT_INVITATION'];
      state.search = state.search.map(item => ({ ...item, joinRequestPending: false }));
      state.myApplications = state.myApplications.map(item => item.applicationId === next.applicationId ? next as AgencyMyApplication : item);
      return route.fulfill({ json: next });
    }

    // Join by application or by invitation.
    if ((found = match(/^\/api\/agencies\/([^/]+)\/join-requests$/)) && method === 'POST') {
      const agency = state.search.find(item => item.id === found![1]);
      if (!agency) return error(route, 404, 'AGENCY_NOT_FOUND');
      const created = joinRequest(agency, people.me, 'app_join_new');
      entry.latestApplication = created;
      state.search = state.search.map(item => item.id === agency.id ? { ...item, joinRequestPending: true } : item);
      state.myApplications.unshift(created);
      return route.fulfill({ json: created });
    }
    if ((found = match(/^\/api\/agencies\/invitations\/([^/]+)\/respond$/)) && method === 'POST') {
      const target = state.myInvitations.find(item => item.invitationId === found![1]);
      if (!target || target.status !== 'PENDING') return error(route, 409, 'AGENCY_INVITATION_UNAVAILABLE');
      target.status = body.action === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED';
      const left = state.myInvitations.filter(item => item.status === 'PENDING');
      entry.pendingInvitations = { count: left.length, latest: left[0] ?? null };
      if (body.action === 'ACCEPT') Object.assign(entry, memberEntry(), { agency: target.agency, pendingInvitations: { count: 0, latest: null } });
      return route.fulfill({ json: target });
    }

    // Members.
    if ((found = match(/^\/api\/agencies\/([^/]+)\/members$/)) && method === 'GET') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const filter = url.searchParams.get('filter');
      return route.fulfill({ json: page_(state.members.filter(member =>
        (!q || member.nickname.toLowerCase().includes(q) || member.userId.toLowerCase() === q) &&
        (!filter || (filter === 'PLAYERS') === (member.platformRole === 'PLAYER')))) });
    }
    if ((found = match(/^\/api\/agencies\/([^/]+)\/members\/([^/]+)$/)) && method === 'DELETE') {
      if (!state.members.some(member => member.membershipId === found![2])) return error(route, 409, 'AGENCY_MEMBER_GONE');
      state.members = state.members.filter(member => member.membershipId !== found![2]);
      if (entry.agency) entry.agency = { ...entry.agency, memberCount: entry.agency.memberCount - 1 };
      return route.fulfill({ status: 204 });
    }

    // Leaving, from the member's side.
    if ((found = match(/^\/api\/agencies\/([^/]+)\/leave-requests$/)) && method === 'POST') {
      if (!body?.reasonCode) return error(route, 422, 'AGENCY_REASON_REQUIRED', 'reasonCode');
      entry.leaveRequest = leaveRequest('WAITING_OWNER', { requestId: 'leave_new', reasonCode: body.reasonCode, note: body.note ?? '', submittedAt: AGENCY_NOW, ownerDeadlineAt: AGENCY_NOW + 72 * HOUR });
      entry.allowedActions = [];
      return route.fulfill({ json: entry.leaveRequest });
    }
    if ((found = match(/^\/api\/agencies\/leave-requests\/([^/]+)\/(withdraw|appeal)$/)) && method === 'POST') {
      const current = entry.leaveRequest;
      if (!current || current.requestId !== found[1] || current.version !== body?.expectedVersion) return error(route, 409, 'AGENCY_REQUEST_ALREADY_DECIDED');
      entry.leaveRequest = found[2] === 'withdraw'
        ? { ...current, status: 'WITHDRAWN', version: current.version + 1, allowedActions: [] }
        : { ...current, status: 'WAITING_PLATFORM', escalation: 'APPEAL', version: current.version + 1, allowedActions: ['WITHDRAW'] };
      if (found[2] === 'withdraw') entry.allowedActions = ['REQUEST_LEAVE'];
      return route.fulfill({ json: entry.leaveRequest });
    }

    // The owner's three queues.
    const decide = <T extends { version: number }>(rows: T[], key: (row: T) => string, id: string, pendingKey: 'joinRequests' | 'playerApplications' | 'leaveRequests') => {
      const row = rows.find(item => key(item) === id);
      if (!row || row.version !== body?.expectedVersion) return error(route, 409, 'AGENCY_REQUEST_ALREADY_DECIDED');
      if (body.action === 'REJECT' && !String(body.reason ?? '').trim()) return error(route, 422, 'AGENCY_REASON_REQUIRED', 'reason');
      rows.splice(rows.indexOf(row), 1);
      if (entry.owner) entry.owner.pending[pendingKey] = Math.max(0, entry.owner.pending[pendingKey] - 1);
      return route.fulfill({ json: { ...row, version: row.version + 1, status: body.action === 'APPROVE' ? 'APPROVED' : 'REJECTED', allowedActions: [] } });
    };
    if ((found = match(/^\/api\/agencies\/([^/]+)\/join-requests$/)) && method === 'GET') return route.fulfill({ json: page_(state.joinRequests) });
    if ((found = match(/^\/api\/agencies\/([^/]+)\/player-applications$/)) && method === 'GET') return route.fulfill({ json: page_(state.playerApplications) });
    if ((found = match(/^\/api\/agencies\/([^/]+)\/leave-requests$/)) && method === 'GET') return route.fulfill({ json: page_(state.leaveRequests) });
    if ((found = match(/^\/api\/agencies\/join-requests\/([^/]+)\/decision$/)) && method === 'POST') return decide(state.joinRequests, row => row.applicationId, found[1], 'joinRequests');
    if ((found = match(/^\/api\/player\/applications\/([^/]+)\/decision$/)) && method === 'POST') return decide(state.playerApplications, row => row.applicationId, found[1], 'playerApplications');
    if ((found = match(/^\/api\/agencies\/leave-requests\/([^/]+)\/decision$/)) && method === 'POST') return decide(state.leaveRequests, row => row.requestId, found[1], 'leaveRequests');

    // Owner invitations.
    if ((found = match(/^\/api\/agencies\/([^/]+)\/invitations$/)) && method === 'GET') return route.fulfill({ json: page_(state.sentInvitations) });
    if ((found = match(/^\/api\/agencies\/([^/]+)\/invitees\/([^/]+)$/)) && method === 'GET') {
      const person = state.directory.find(item => item.userId.toLowerCase() === decodeURIComponent(found![2]).toLowerCase());
      return person ? route.fulfill({ json: person }) : error(route, 404, 'AGENCY_INVITEE_NOT_FOUND');
    }
    if ((found = match(/^\/api\/agencies\/([^/]+)\/invitations$/)) && method === 'POST') {
      const person = state.directory.find(item => item.userId === body?.userId);
      if (!person || !entry.agency) return error(route, 422, 'AGENCY_INVITEE_INVALID', 'userId');
      const created = { ...invitation(entry.agency, person, 'inv_new_' + person.userId), sentAt: AGENCY_NOW, expiresAt: AGENCY_NOW + 7 * DAY };
      state.sentInvitations.unshift(created);
      return route.fulfill({ json: created });
    }

    // Edit the agency.
    if ((found = match(/^\/api\/agencies\/([^/]+)\/profile-changes$/)) && method === 'POST') {
      if (!body?.name) return error(route, 422, 'AGENCY_NAME_INVALID', 'name');
      const change: AgencyProfileChange = { changeId: 'chg_new', version: 1, status: 'PENDING_REVIEW', profile: profileFrom(body), submittedAt: AGENCY_NOW, decision: null };
      if (entry.owner) entry.owner.profileChange = change;
      return route.fulfill({ json: change });
    }

    return error(route, 404, 'NOT_FOUND');
  };

  await page.route('**/api/agencies/**', handle);
  await page.route('**/api/player/applications/**', handle);
  await page.route('**/api/uploads/signed', handle);
  await page.route('**/api/uploads/dev-put?**', handle);

  return {
    state,
    calls,
    /** The next `times` matching requests answer with this status instead of the normal result. */
    fail(method: string, path: RegExp, status: number, body?: unknown, times = 1) { failures.push({ method, path, status, body, times }); },
    setOffline(value: boolean) { offline = value; },
    writes: () => calls.filter(call => call.method !== 'GET'),
  };
}
