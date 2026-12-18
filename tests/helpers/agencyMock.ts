import { deflateSync } from 'node:zlib';
import type { Page, Route } from '@playwright/test';
import type { ZodTypeAny } from 'zod';
import {
  AGENCY_API_ROUTES,
  AGENCY_ERROR_CODES,
  AgencyCreateApplicationSchema,
  AgencyDecisionInputSchema,
  AgencyEntrySchema,
  AgencyErrorEnvelopeSchema,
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
  AgencyMembershipSchema,
  AgencyMyApplicationSchema,
  AgencyPersonSchema,
  AgencyPlayerApplicationSchema,
  AgencyProfileChangeSchema,
  AgencyProfileInputSchema,
  AgencyResubmitCreationInputSchema,
  AgencySearchQuerySchema,
  AgencySearchResultSchema,
  AgencyWithdrawInputSchema,
  PLAYER_APPLICATION_API_ROUTES,
  PLAYER_APPLICATION_ERROR_CODES,
  PlayerApplicationDecisionInputSchema,
  PlayerApplicationDecisionResponseSchema,
  PlayerApplicationDetailSchema,
  createAgencyPageSchema,
  type AgencyCreateApplication,
  type AgencyDecision,
  type AgencyEntry,
  type AgencyInvitation,
  type AgencyJoinRequest,
  type AgencyLeaveRequest,
  type AgencyMember,
  type AgencyMyApplication,
  type AgencyPerson,
  type AgencyPlayerApplication,
  type AgencyProfile,
  type AgencyProfileChange,
  type AgencyRouteDescriptor,
  type AgencySearchResult,
  type AgencySummary,
  type PlayerApplicationDecisionResponse,
  type PlayerApplicationDetail,
} from '../../shared/agency';

/**
 * A browser-side stand-in for the agency backend, which is built separately. It answers the routes
 * of the shared contract (shared/agency.ts) from an in-memory state through page.route, and moves
 * that state the way the PRD describes (apply → pending, accept → member, …), so a flow can be
 * followed across pages. It proves the pages, not the server.
 *
 * It is tied to the contract in three ways: requests are matched against `AGENCY_API_ROUTES` (plus the
 * three player-application reads an owner's review uses) and nothing else; every request body, query and idempotency key is checked with the contract's input
 * schemas; every answer is checked with the contract's response schemas. Anything that does not fit
 * is collected in `problems`, which the specs expect to stay empty.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Fixed clock for timestamps in fixtures, so screenshots do not change from run to run. */
export const AGENCY_NOW = Date.UTC(2026, 11, 15, 9, 0, 0);

/** A flat-colour PNG, so a cover or screenshot that loaded can be told from the placeholder in a picture. */
function png(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    let crc = 0xffffffff;
    for (const byte of body) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    const size = Buffer.alloc(4); size.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4); sum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([size, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([r, g, b]))]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), chunk('IEND', Buffer.alloc(0)),
  ]);
}
/** A real PNG, for the cover upload field. */
export const sampleCoverPng = png(320, 180, [58, 76, 138]);
const coverImage = sampleCoverPng;
const screenshotImage = png(360, 200, [44, 92, 84]);

/** The address the server gives a cover: public for a live agency's current cover, sign-in only otherwise. */
export const coverPath = (key: string) => '/api/agencies/covers/' + encodeURIComponent(key);

export const people = {
  owner: { userId: 'U100200', nickname: 'Sara Al-Harbi', avatarUrl: null },
  me: { userId: 'U100917', nickname: 'Buyer One', avatarUrl: null },
  lina: { userId: 'U100318', nickname: 'Lina', avatarUrl: null },
  omar: { userId: 'U100455', nickname: 'عمر الفيصل', avatarUrl: null },
  deniz: { userId: 'U100671', nickname: 'Deniz Yıldız', avatarUrl: null },
  kai: { userId: 'U100702', nickname: 'Kai', avatarUrl: null },
} satisfies Record<string, AgencyPerson>;

export const nightOwls: AgencySummary = {
  id: 'ag_1', publicId: '482913', name: 'Night Owls', coverUrl: coverPath('agency/night-owls.png'), region: 'ar', status: 'ACTIVE',
  intro: 'Evening squads for PUBG and Valorant. Friendly voice chat, Arabic and English.',
  owner: people.owner, memberCount: 24,
};
export const nightOwlsTwin: AgencySummary = {
  id: 'ag_2', publicId: '771045', name: 'Night Owls', coverUrl: null, region: 'ar', status: 'ACTIVE', intro: 'Another agency with the same name.',
  owner: people.deniz, memberCount: 6,
};
export const desertFalcons: AgencySummary = {
  id: 'ag_3', publicId: '305518', name: 'صقور الصحراء', coverUrl: null, region: 'ar', status: 'ACTIVE', intro: 'فريق ودّي للعب المسائي.',
  owner: people.omar, memberCount: 112,
};

/** A search row. The server says per agency whether the viewer may apply to it. */
export const searchResult = (agency: AgencySummary, patch: Partial<Pick<AgencySearchResult, 'joinRequestPending' | 'allowedActions'>> = {}): AgencySearchResult => ({
  ...agency, joinRequestPending: false, allowedActions: ['APPLY_JOIN'], ...patch,
});

export function emptyEntry(): AgencyEntry {
  return {
    role: 'NONE', region: 'ar', allowedActions: ['CREATE_AGENCY', 'APPLY_JOIN', 'ACCEPT_INVITATION'], cooldownUntil: null, leaveCooldownDays: 7,
    agency: null, membership: null, latestApplication: null, pendingInvitations: { count: 0, latest: null }, leaveRequest: null, owner: null,
  };
}

export const creationApplication = (status: AgencyCreateApplication['status'], reason?: string): AgencyCreateApplication => ({
  type: 'CREATE_AGENCY', applicationId: 'app_create_1', version: status === 'PENDING_REVIEW' ? 1 : 2, status, submittedAt: AGENCY_NOW - 3 * HOUR, region: 'ar',
  // A cover that is not approved yet: only its applicant and the platform can read it.
  profile: { name: 'Riyadh Legends', coverUrl: coverPath('agency/riyadh-legends.png'), intro: 'A new home for Riyadh players.' },
  decision: status === 'REJECTED' ? { action: 'REJECT', source: 'PLATFORM', reason, decidedAt: AGENCY_NOW - HOUR } : null,
  allowedActions: status === 'PENDING_REVIEW' ? ['WITHDRAW'] : status === 'REJECTED' ? ['RESUBMIT'] : [],
});

export const joinRequest = (agency: AgencySummary, applicant: AgencyPerson, id = 'app_join_1'): AgencyJoinRequest => ({
  type: 'JOIN_AGENCY', applicationId: id, version: 1, status: 'PENDING_REVIEW', submittedAt: AGENCY_NOW - 5 * HOUR, expiresAt: AGENCY_NOW - 5 * HOUR + 7 * DAY,
  agency, applicant: { ...applicant, platformRole: 'USER' }, decision: null, allowedActions: ['WITHDRAW'],
});

/**
 * An invitation as one side sees it: the invited user may accept or decline while it is pending,
 * the owner who sent it may revoke it. Nothing is allowed once it has an outcome.
 */
export const invitation = (
  agency: AgencySummary, invitee: AgencyPerson, id = 'inv_1', status: AgencyInvitation['status'] = 'PENDING', viewer: 'INVITEE' | 'OWNER' = 'INVITEE',
): AgencyInvitation => ({
  invitationId: id, version: 1, status, agency, invitee, sentAt: AGENCY_NOW - DAY, expiresAt: AGENCY_NOW + 6 * DAY,
  respondedAt: status === 'PENDING' ? null : AGENCY_NOW - 2 * HOUR,
  allowedActions: status !== 'PENDING' ? [] : viewer === 'OWNER' ? ['REVOKE'] : ['ACCEPT', 'DECLINE'],
});

export const leaveRequest = (status: AgencyLeaveRequest['status'], extra: Partial<AgencyLeaveRequest> = {}): AgencyLeaveRequest => ({
  requestId: 'leave_1', version: 1, status, agencyId: nightOwls.id, agencyName: nightOwls.name, membershipId: 'm_me',
  member: { ...people.me, platformRole: 'PLAYER' }, reasonCode: 'NO_TIME', note: 'Exams until January.',
  submittedAt: AGENCY_NOW - 6 * HOUR, ownerDeadlineAt: AGENCY_NOW - 6 * HOUR + 72 * HOUR, escalation: null,
  ownerDecision: null, platformDecision: null, leftAt: null,
  allowedActions: status === 'OWNER_REJECTED' ? ['APPEAL', 'WITHDRAW'] : status === 'WAITING_OWNER' || status === 'WAITING_PLATFORM' ? ['WITHDRAW'] : [],
  ...extra,
});

export const profileChange = (profile: AgencyProfile, extra: Partial<AgencyProfileChange> = {}): AgencyProfileChange => ({
  changeId: 'chg_1', agencyId: nightOwls.id, version: 1, status: 'PENDING_REVIEW', profile,
  previousProfile: { name: nightOwls.name, coverUrl: nightOwls.coverUrl, intro: nightOwls.intro },
  submittedAt: AGENCY_NOW - HOUR, decision: null,
  // Only the platform reviews a profile change, so the owner is offered nothing here.
  allowedActions: [],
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

/** What Lina sent with application A17, as its reviewer reads it. */
export const playerApplicationDetail = (): PlayerApplicationDetail => ({
  applicationId: 'A17', version: 3, type: 'FIRST_PLAYER', status: 'PENDING_REVIEW', gameId: 'valorant', gameName: 'Valorant', region: 'ar',
  applicant: people.lina, membershipId: 'm_lina', agencyId: nightOwls.id, viewerScope: 'AGENCY_OWNER',
  gameDetails: {
    gameAccountId: 'Lina#7781', rank: 'Diamond 2', role: 'Controller', server: 'Middle East', platform: 'PC', style: 'Calm shot-caller',
    introduction: 'Three seasons in Diamond. I play evenings, Riyadh time, and I am happy to coach new players.',
    evidenceAttachments: [
      { attachmentId: 'ev_1', mime: 'image/png', accessPath: '/api/player/applications/A17/evidence/0' },
      { attachmentId: 'ev_2', mime: 'image/png', accessPath: '/api/player/applications/A17/evidence/1' },
    ],
  },
  presentation: { coverUrl: '/api/player/covers/' + encodeURIComponent('player/lina-valorant.png'), coverIntro: 'Evening Valorant, calm comms.', voiceGreeting: null },
  services: [{ name: 'Ranked duo', description: 'Two ranked matches with voice chat.', unit: 'match', unitPrice: 120 }],
  submittedAt: AGENCY_NOW - 4 * HOUR, decision: null, allowedActions: ['APPROVE', 'REJECT'],
});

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
  /**
   * Stored covers by key. PUBLIC: the current cover of a live agency, readable by anyone.
   * RESTRICTED: under review or refused, readable only with a sign-in token. A key not listed does not exist.
   */
  covers: Record<string, 'PUBLIC' | 'RESTRICTED'>;
  /** Player applications the viewer may open in full, by ID. One not listed answers 403: the right to review it is gone. */
  playerDetails: Record<string, PlayerApplicationDetail>;
  /** Rows per answer of a list route; the rest follows through `nextCursor`. */
  pageSize: number;
};

export function ownerQueues(): Pick<AgencyMockState, 'joinRequests' | 'playerApplications' | 'leaveRequests' | 'sentInvitations'> {
  const mine = { ...nightOwls, owner: people.me };
  return {
    joinRequests: [
      { ...joinRequest(mine, people.kai, 'app_join_kai'), allowedActions: ['APPROVE', 'REJECT'] },
      { ...joinRequest(mine, people.omar, 'app_join_omar'), applicant: { ...people.omar, platformRole: 'PLAYER' }, allowedActions: ['APPROVE', 'REJECT'] },
    ],
    playerApplications: [{
      applicationId: 'A17', version: 3, type: 'FIRST_PLAYER', status: 'PENDING_REVIEW', gameId: 'valorant', gameName: 'Valorant',
      applicant: people.lina, membershipId: 'm_lina', submittedAt: AGENCY_NOW - 4 * HOUR, decision: null, allowedActions: ['APPROVE', 'REJECT'],
    }],
    leaveRequests: [leaveRequest('WAITING_OWNER', {
      requestId: 'leave_deniz', membershipId: 'm_deniz', member: { ...people.deniz, platformRole: 'USER' }, reasonCode: 'JOIN_ANOTHER',
      note: 'Moving to a friend’s agency.', allowedActions: ['APPROVE', 'REJECT'],
    })],
    sentInvitations: [
      invitation(mine, people.kai, 'inv_kai', 'PENDING', 'OWNER'),
      invitation(mine, people.lina, 'inv_lina', 'ACCEPTED', 'OWNER'),
      invitation(mine, people.omar, 'inv_omar', 'DECLINED', 'OWNER'),
      invitation(mine, people.deniz, 'inv_deniz', 'EXPIRED', 'OWNER'),
    ],
  };
}

/** The player-application reads an owner's review needs. They live in the player contract, next to the decision route. */
const PLAYER_READS = {
  playerApplicationDetail: PLAYER_APPLICATION_API_ROUTES.getApplication,
  playerEvidence: PLAYER_APPLICATION_API_ROUTES.getEvidence,
  playerCover: PLAYER_APPLICATION_API_ROUTES.getCover,
} as const;
const MOCK_ROUTES = { ...AGENCY_API_ROUTES, ...PLAYER_READS };
type RouteName = keyof typeof MOCK_ROUTES;
type Body = { [key: string]: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
type Answer = { status: number; json?: unknown; image?: Buffer };
type Failure = { method: string; path: RegExp; status: number; body?: unknown; times: number };
export type AgencyCall = { method: string; path: string; body: unknown; idempotencyKey: string | null; authorized: boolean };

/** The contract's routes as matchers. Fixed paths come first, so `/me/invitations` is not read as an agency ID. */
const routeTable = (Object.entries(MOCK_ROUTES) as [RouteName, AgencyRouteDescriptor][])
  .map(([name, route]) => ({
    name, route,
    keys: [...route.path.matchAll(/:(\w+)/g)].map(found => found[1]),
    pattern: new RegExp('^' + route.path.replace(/:(\w+)/g, '([^/]+)') + '$'),
  }))
  .sort((a, b) => a.keys.length - b.keys.length);

/** What each write must send, by the contract. Routes not listed take no body. */
const inputSchemas: Partial<Record<RouteName, ZodTypeAny>> = {
  submitCreation: AgencyProfileInputSchema,
  resubmitCreation: AgencyResubmitCreationInputSchema,
  withdrawCreation: AgencyWithdrawInputSchema,
  withdrawJoinRequest: AgencyWithdrawInputSchema,
  respondToInvitation: AgencyInvitationRespondInputSchema,
  requestLeave: AgencyLeaveCreateInputSchema,
  withdrawLeave: AgencyWithdrawInputSchema,
  appealLeave: AgencyLeaveAppealInputSchema,
  decideJoinRequest: AgencyDecisionInputSchema,
  decidePlayerApplication: PlayerApplicationDecisionInputSchema,
  decideLeaveRequest: AgencyDecisionInputSchema,
  invite: AgencyInvitationCreateInputSchema,
  revokeInvitation: AgencyInvitationRevokeInputSchema,
  submitProfileChange: AgencyProfileInputSchema,
};

const summaryOf = (agency: AgencySummary): AgencySummary => ({
  id: agency.id, publicId: agency.publicId, name: agency.name, coverUrl: agency.coverUrl, intro: agency.intro,
  region: agency.region, status: agency.status, owner: agency.owner, memberCount: agency.memberCount,
});

export async function mockAgency(page: Page, initial: Partial<AgencyMockState> = {}) {
  const state: AgencyMockState = {
    entry: emptyEntry(), search: [], myApplications: [], myInvitations: [], members: [...memberList],
    joinRequests: [], playerApplications: [], leaveRequests: [], sentInvitations: [], directory: Object.values(people), pageSize: 50,
    covers: { 'agency/night-owls.png': 'PUBLIC', 'agency/riyadh-legends.png': 'RESTRICTED', 'agency/night-owls-new.png': 'RESTRICTED', 'player/lina-valorant.png': 'RESTRICTED' },
    playerDetails: { A17: playerApplicationDetail() },
    ...initial,
  };
  const calls: AgencyCall[] = [];
  const problems: string[] = [];
  const failures: Failure[] = [];
  /** Answers already given, by idempotency key: the same key with the same body gets the same answer. */
  const answered = new Map<string, { body: string; answer: Answer }>();
  let offline = false;

  const handle = async (route: Route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const path = url.pathname;
    const label = `${method} ${path}`;
    let body: Body | undefined;
    try { body = request.postDataJSON() ?? undefined; } catch { body = undefined; }
    const idempotencyKey = await request.headerValue('idempotency-key');
    const authorized = /^Bearer \S+/.test(await request.headerValue('authorization') ?? '');
    calls.push({ method, path, body, idempotencyKey, authorized });

    if (offline) return route.abort();
    const send = (answer: Answer) => answer.image ? route.fulfill({ status: 200, contentType: 'image/png', body: answer.image })
      : answer.json === undefined ? route.fulfill({ status: answer.status }) : route.fulfill({ status: answer.status, json: answer.json });
    const failure = failures.find(item => item.method === method && item.path.test(path) && item.times > 0);
    if (failure) {
      failure.times -= 1;
      return send({ status: failure.status, json: failure.body ?? { error: { code: 'HTTP_' + failure.status, message: 'mocked' } } });
    }

    // The signed-upload steps belong to the project's upload route, not to the agency contract.
    if (method === 'POST' && path === '/api/uploads/signed') return send({ status: 200, json: { url: '/api/uploads/dev-put?key=cover_1', key: 'agency/cover_1.png', maxBytes: 5 * 1024 * 1024, fields: {} } });
    if (method === 'PUT' && path === '/api/uploads/dev-put') return send({ status: 200, json: {} });

    /** An answer of the contract. One that does not fit its schema is a fault of this stand-in. */
    const ok = (schema: ZodTypeAny, json: unknown): Answer => {
      const checked = schema.safeParse(json);
      if (!checked.success) problems.push(`${label}: the answer does not fit the contract: ${checked.error.issues.map(issue => `${issue.path.join('.')} ${issue.message}`).join('; ')}`);
      return { status: 200, json };
    };
    const error = (status: number, code: string, details?: { field?: string; currentVersion?: number }): Answer => {
      const json = { error: { code, message: code, ...(details ? { details } : {}) } };
      if (!AgencyErrorEnvelopeSchema.safeParse(json).success) problems.push(`${label}: the error does not fit the contract`);
      return { status, json };
    };
    const conflict = (code: string) => error(409, code);
    const stale = (currentVersion: number) => error(409, AGENCY_ERROR_CODES.VERSION_CONFLICT, { currentVersion });

    let hit: { name: RouteName; route: AgencyRouteDescriptor; params: Record<string, string> } | undefined;
    for (const row of routeTable) {
      const found = row.route.method === method ? path.match(row.pattern) : null;
      if (!found) continue;
      hit = { name: row.name, route: row.route, params: Object.fromEntries(row.keys.map((key, index) => [key, decodeURIComponent(found[index + 1])])) };
      break;
    }
    if (!hit) {
      problems.push(`${label}: the client asked for a route the contract does not have`);
      return send(error(404, AGENCY_ERROR_CODES.NOT_FOUND));
    }
    const { name, params } = hit;

    if (hit.route.requiresIdempotencyKey) {
      if (!AgencyIdempotencyKeySchema.safeParse(idempotencyKey).success) {
        problems.push(`${label}: a write without a valid Idempotency-Key`);
        return send(error(422, AGENCY_ERROR_CODES.IDEMPOTENCY_KEY_REQUIRED));
      }
      const before = answered.get(idempotencyKey!);
      if (before) return send(before.body === JSON.stringify(body ?? null) ? before.answer : conflict(AGENCY_ERROR_CODES.IDEMPOTENCY_CONFLICT));
    } else if (idempotencyKey) {
      problems.push(`${label}: an Idempotency-Key on a read`);
    }
    const input = inputSchemas[name];
    if (input) {
      const checked = input.safeParse(body);
      if (!checked.success) {
        const issue = checked.error.issues[0];
        problems.push(`${label}: the request body does not fit the contract: ${issue.path.join('.')} ${issue.message}`);
        return send(error(422, AGENCY_ERROR_CODES.VALIDATION_FAILED, { field: String(issue.path[0] ?? '') || undefined }));
      }
    }

    const entry = state.entry;
    const cursor = url.searchParams.get('cursor');
    const paged = <T,>(schema: ZodTypeAny, items: T[]): Answer => {
      const start = cursor ? Number(cursor) : 0;
      const end = start + state.pageSize;
      return ok(createAgencyPageSchema(schema), { items: items.slice(start, end), nextCursor: end < items.length ? String(end) : null });
    };
    /** The submitted profile. A new cover is stored as restricted until approved; without one the cover on file is kept. */
    const profileFrom = (from: Body, kept: string | null = null): AgencyProfile => {
      if (from.coverKey) state.covers[String(from.coverKey)] = 'RESTRICTED';
      return { name: String(from.name).trim(), intro: String(from.intro).trim(), coverUrl: from.coverKey ? coverPath(String(from.coverKey)) : kept };
    };
    const decisionOf = (from: Body): AgencyDecision => ({
      action: from.action, source: 'OWNER', decidedAt: AGENCY_NOW, ...(from.action === 'REJECT' ? { reason: String(from.reason).trim() } : {}),
    });
    const everything: AgencyEntry['allowedActions'] = ['CREATE_AGENCY', 'APPLY_JOIN', 'ACCEPT_INVITATION'];

    /** Withdraw the viewer's own pending creation or join request. */
    const withdrawApplication = (type: AgencyMyApplication['type']): Answer => {
      const current = entry.latestApplication;
      if (!current || current.type !== type || current.applicationId !== params.applicationId) return error(404, AGENCY_ERROR_CODES.APPLICATION_NOT_FOUND);
      if (current.status !== 'PENDING_REVIEW') return conflict(AGENCY_ERROR_CODES.REQUEST_ALREADY_DECIDED);
      if (current.version !== body!.expectedVersion) return stale(current.version);
      const next: AgencyMyApplication = { ...current, status: 'WITHDRAWN', version: current.version + 1, allowedActions: [] };
      entry.latestApplication = next;
      entry.allowedActions = everything;
      if (next.type === 'JOIN_AGENCY') state.search = state.search.map(item => item.id === next.agency.id ? searchResult(summaryOf(item)) : item);
      state.myApplications = state.myApplications.map(item => item.applicationId === next.applicationId ? next : item);
      return ok(AgencyMyApplicationSchema, next);
    };

    /** One row of an owner queue, decided. The row leaves the queue; a second decision finds nothing to decide. */
    const takeFromQueue = <T extends { version?: number }>(rows: T[], key: (row: T) => string, id: string, pendingKey: 'joinRequests' | 'playerApplications' | 'leaveRequests', codes: { decided: string; stale: string }): { row: T } | { refused: Answer } => {
      const row = rows.find(item => key(item) === id);
      if (!row) return { refused: conflict(codes.decided) };
      if (row.version !== body!.expectedVersion) return { refused: error(409, codes.stale, { currentVersion: row.version }) };
      rows.splice(rows.indexOf(row), 1);
      if (entry.owner) entry.owner.pending[pendingKey] = Math.max(0, entry.owner.pending[pendingKey] - 1);
      return { row };
    };
    const agencyCodes = { decided: AGENCY_ERROR_CODES.REQUEST_ALREADY_DECIDED, stale: AGENCY_ERROR_CODES.VERSION_CONFLICT };

    const handlers: Record<RouteName, () => Answer> = {
      // --- Entry and the non-member side ---------------------------------------------------------
      entry: () => ok(AgencyEntrySchema, entry),
      search: () => {
        const query = AgencySearchQuerySchema.safeParse({ q: url.searchParams.get('q') ?? '', ...(cursor ? { cursor } : {}) });
        if (!query.success) {
          problems.push(`${label}: the search query does not fit the contract`);
          return error(422, AGENCY_ERROR_CODES.VALIDATION_FAILED, { field: 'q' });
        }
        const q = query.data.q.toLowerCase();
        return paged(AgencySearchResultSchema, state.search.filter(item =>
          item.publicId === q || item.name.toLowerCase().includes(q) || item.owner.userId.toLowerCase() === q));
      },
      myApplications: () => paged(AgencyMyApplicationSchema, state.myApplications),
      // Every invitation the user ever received, answered and lapsed ones included, as the server lists them.
      myInvitations: () => paged(AgencyInvitationSchema, state.myInvitations),
      // A cover: anyone may read a public one; a restricted one needs the sign-in token. Otherwise it does not exist.
      getCover: () => {
        const access = Object.hasOwn(state.covers, params.key) ? state.covers[params.key] : null;
        return access === 'PUBLIC' || (access === 'RESTRICTED' && authorized) ? { status: 200, image: coverImage } : error(404, AGENCY_ERROR_CODES.NOT_FOUND);
      },

      submitCreation: () => {
        if (entry.latestApplication?.type === 'CREATE_AGENCY' && entry.latestApplication.status === 'PENDING_REVIEW') return conflict(AGENCY_ERROR_CODES.CREATION_PENDING);
        const created: AgencyCreateApplication = { ...creationApplication('PENDING_REVIEW'), applicationId: 'app_create_new', submittedAt: AGENCY_NOW, profile: profileFrom(body!) };
        entry.latestApplication = created;
        entry.allowedActions = [];
        state.myApplications.unshift(created);
        return ok(AgencyCreateApplicationSchema, created);
      },
      resubmitCreation: () => {
        const current = entry.latestApplication;
        if (!current || current.type !== 'CREATE_AGENCY' || current.applicationId !== params.applicationId) return error(404, AGENCY_ERROR_CODES.APPLICATION_NOT_FOUND);
        if (!current.allowedActions.includes('RESUBMIT')) return conflict(AGENCY_ERROR_CODES.REQUEST_ALREADY_DECIDED);
        if (current.version !== body!.expectedVersion) return stale(current.version);
        const next: AgencyCreateApplication = { ...current, status: 'PENDING_REVIEW', version: current.version + 1, submittedAt: AGENCY_NOW, profile: profileFrom(body!, current.profile.coverUrl), decision: null, allowedActions: ['WITHDRAW'] };
        entry.latestApplication = next;
        entry.allowedActions = [];
        state.myApplications = state.myApplications.map(item => item.applicationId === next.applicationId ? next : item);
        return ok(AgencyCreateApplicationSchema, next);
      },
      withdrawCreation: () => withdrawApplication('CREATE_AGENCY'),

      applyToJoin: () => {
        const agency = state.search.find(item => item.id === params.agencyId);
        if (!agency) return error(404, AGENCY_ERROR_CODES.NOT_FOUND);
        if (entry.cooldownUntil !== null && entry.cooldownUntil > AGENCY_NOW) return conflict(AGENCY_ERROR_CODES.COOLDOWN_ACTIVE);
        if (agency.joinRequestPending) return conflict(AGENCY_ERROR_CODES.JOIN_REQUEST_EXISTS);
        const created = { ...joinRequest(summaryOf(agency), people.me, 'app_join_new'), submittedAt: AGENCY_NOW, expiresAt: AGENCY_NOW + 7 * DAY };
        entry.latestApplication = created;
        state.search = state.search.map(item => item.id === agency.id ? searchResult(summaryOf(item), { joinRequestPending: true, allowedActions: [] }) : item);
        state.myApplications.unshift(created);
        return ok(AgencyJoinRequestSchema, created);
      },
      withdrawJoinRequest: () => withdrawApplication('JOIN_AGENCY'),

      respondToInvitation: () => {
        const target = state.myInvitations.find(item => item.invitationId === params.invitationId);
        if (!target) return error(404, AGENCY_ERROR_CODES.INVITATION_NOT_FOUND);
        if (target.status !== 'PENDING' || !target.allowedActions.includes(body!.action)) return conflict(AGENCY_ERROR_CODES.INVITATION_UNAVAILABLE);
        if (target.version !== body!.expectedVersion) return stale(target.version);
        Object.assign(target, { status: body!.action === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED', version: target.version + 1, respondedAt: AGENCY_NOW, allowedActions: [] });
        const left = state.myInvitations.filter(item => item.status === 'PENDING');
        entry.pendingInvitations = { count: left.length, latest: left[0] ?? null };
        if (body!.action === 'ACCEPT') {
          Object.assign(entry, memberEntry(), {
            agency: target.agency, pendingInvitations: { count: 0, latest: null },
            membership: { membershipId: 'm_me', agencyId: target.agency.id, joinedAt: AGENCY_NOW },
          });
        }
        return ok(AgencyInvitationSchema, target);
      },

      // --- Members -------------------------------------------------------------------------------
      members: () => {
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        const filter = url.searchParams.get('filter');
        return paged(AgencyMemberSchema, state.members.filter(member =>
          (!q || member.nickname.toLowerCase().includes(q) || member.userId.toLowerCase() === q) &&
          (!filter || filter === 'ALL' || (filter === 'PLAYERS') === (member.platformRole === 'PLAYER'))));
      },
      removeMember: () => {
        const member = state.members.find(item => item.membershipId === params.membershipId);
        if (!member) return conflict(AGENCY_ERROR_CODES.MEMBER_GONE);
        if (member.isOwner) return conflict(AGENCY_ERROR_CODES.OWNER_CANNOT_REMOVE_SELF);
        state.members = state.members.filter(item => item !== member);
        if (entry.agency) entry.agency = { ...entry.agency, memberCount: entry.agency.memberCount - 1 };
        return ok(AgencyMembershipSchema, { membershipId: member.membershipId, agencyId: params.agencyId, joinedAt: member.joinedAt, leftAt: AGENCY_NOW, leaveMethod: 'OWNER_REMOVED' });
      },

      // --- Leaving, from the member's side -------------------------------------------------------
      requestLeave: () => {
        if (entry.role === 'OWNER') return conflict(AGENCY_ERROR_CODES.OWNER_CANNOT_LEAVE);
        if (!entry.membership) return error(403, AGENCY_ERROR_CODES.FORBIDDEN);
        if (entry.leaveRequest && ['WAITING_OWNER', 'OWNER_REJECTED', 'WAITING_PLATFORM'].includes(entry.leaveRequest.status)) return conflict(AGENCY_ERROR_CODES.LEAVE_REQUEST_EXISTS);
        entry.leaveRequest = leaveRequest('WAITING_OWNER', {
          requestId: 'leave_new', membershipId: entry.membership.membershipId, reasonCode: body!.reasonCode, note: String(body!.note ?? '').trim(),
          submittedAt: AGENCY_NOW, ownerDeadlineAt: AGENCY_NOW + 72 * HOUR,
        });
        entry.allowedActions = [];
        return ok(AgencyLeaveRequestSchema, entry.leaveRequest);
      },
      withdrawLeave: () => {
        const current = entry.leaveRequest;
        if (!current || current.requestId !== params.requestId) return error(404, AGENCY_ERROR_CODES.LEAVE_REQUEST_NOT_FOUND);
        if (!current.allowedActions.includes('WITHDRAW')) return conflict(AGENCY_ERROR_CODES.REQUEST_ALREADY_DECIDED);
        if (current.version !== body!.expectedVersion) return stale(current.version);
        entry.leaveRequest = { ...current, status: 'WITHDRAWN', version: current.version + 1, allowedActions: [] };
        entry.allowedActions = ['REQUEST_LEAVE'];
        return ok(AgencyLeaveRequestSchema, entry.leaveRequest);
      },
      appealLeave: () => {
        const current = entry.leaveRequest;
        if (!current || current.requestId !== params.requestId) return error(404, AGENCY_ERROR_CODES.LEAVE_REQUEST_NOT_FOUND);
        if (!current.allowedActions.includes('APPEAL')) return conflict(AGENCY_ERROR_CODES.REQUEST_ALREADY_DECIDED);
        if (current.version !== body!.expectedVersion) return stale(current.version);
        entry.leaveRequest = {
          ...current, status: 'WAITING_PLATFORM', escalation: 'APPEAL', escalatedAt: AGENCY_NOW, appealNote: body!.note ?? null,
          version: current.version + 1, allowedActions: ['WITHDRAW'],
        };
        return ok(AgencyLeaveRequestSchema, entry.leaveRequest);
      },

      // --- The owner's three queues --------------------------------------------------------------
      joinRequests: () => paged(AgencyJoinRequestSchema, state.joinRequests),
      decideJoinRequest: () => {
        const taken = takeFromQueue(state.joinRequests, item => item.applicationId, params.applicationId, 'joinRequests', agencyCodes);
        if ('refused' in taken) return taken.refused;
        const { row } = taken;
        const decided: AgencyJoinRequest = { ...row, version: row.version + 1, status: body!.action === 'APPROVE' ? 'APPROVED' : 'REJECTED', decision: decisionOf(body!), allowedActions: [] };
        return ok(AgencyJoinRequestSchema, decided);
      },
      playerApplications: () => paged(AgencyPlayerApplicationSchema, state.playerApplications),
      // Shared with the platform back office: its own answer shape and its own conflict codes.
      decidePlayerApplication: () => {
        const taken = takeFromQueue(state.playerApplications, item => item.applicationId, params.applicationId, 'playerApplications',
          { decided: PLAYER_APPLICATION_ERROR_CODES.ALREADY_DECIDED, stale: PLAYER_APPLICATION_ERROR_CODES.VERSION_CONFLICT });
        if ('refused' in taken) return taken.refused;
        const { row } = taken;
        const approved = body!.action === 'APPROVE';
        const decided: PlayerApplicationDecisionResponse = {
          applicationId: row.applicationId, type: row.type, version: row.version + 1, status: approved ? 'APPROVED' : 'REJECTED', source: 'OWNER',
          decidedAt: AGENCY_NOW, gameId: row.gameId,
          ...(approved ? {} : { reason: String(body!.reason).trim() }),
          ...(approved && row.type === 'FIRST_PLAYER' ? { workStatus: 'OFFLINE' as const, listed: true } : {}),
        };
        return ok(PlayerApplicationDecisionResponseSchema, decided);
      },
      // What the applicant sent, for whoever may review it. Screenshots and the unapproved cover need the token.
      playerApplicationDetail: () => {
        const detail = Object.hasOwn(state.playerDetails, params.applicationId) ? state.playerDetails[params.applicationId] : null;
        return detail ? ok(PlayerApplicationDetailSchema, detail) : error(403, PLAYER_APPLICATION_ERROR_CODES.REVIEW_PERMISSION_LOST);
      },
      playerEvidence: () => {
        const detail = Object.hasOwn(state.playerDetails, params.applicationId) ? state.playerDetails[params.applicationId] : null;
        const listed = detail?.gameDetails.evidenceAttachments.some(item => item.accessPath === path);
        return listed && authorized ? { status: 200, image: screenshotImage } : error(404, AGENCY_ERROR_CODES.NOT_FOUND);
      },
      playerCover: () => state.covers[params.key] && authorized ? { status: 200, image: coverImage } : error(404, AGENCY_ERROR_CODES.NOT_FOUND),
      leaveRequests: () => paged(AgencyLeaveRequestSchema, state.leaveRequests),
      decideLeaveRequest: () => {
        const taken = takeFromQueue(state.leaveRequests, item => item.requestId, params.requestId, 'leaveRequests', agencyCodes);
        if ('refused' in taken) return taken.refused;
        const { row } = taken;
        // Agreeing is not the end: the request goes on to the platform for the final approval.
        const decided: AgencyLeaveRequest = body!.action === 'APPROVE'
          ? { ...row, version: row.version + 1, status: 'WAITING_PLATFORM', escalation: 'OWNER_APPROVED', escalatedAt: AGENCY_NOW, ownerDecision: decisionOf(body!), allowedActions: [] }
          : { ...row, version: row.version + 1, status: 'OWNER_REJECTED', ownerDecision: decisionOf(body!), allowedActions: [] };
        return ok(AgencyLeaveRequestSchema, decided);
      },

      // --- Owner invitations ---------------------------------------------------------------------
      invitations: () => paged(AgencyInvitationSchema, state.sentInvitations),
      findInvitee: () => {
        const person = state.directory.find(item => item.userId.toLowerCase() === params.userId.toLowerCase());
        return person ? ok(AgencyPersonSchema, person) : error(404, AGENCY_ERROR_CODES.INVITEE_NOT_FOUND);
      },
      invite: () => {
        const person = state.directory.find(item => item.userId === body!.userId);
        if (!person || !entry.agency) return error(404, AGENCY_ERROR_CODES.INVITEE_NOT_FOUND);
        if (state.sentInvitations.some(item => item.invitee.userId === person.userId && item.status === 'PENDING')) return conflict(AGENCY_ERROR_CODES.INVITATION_EXISTS);
        const created: AgencyInvitation = { ...invitation(entry.agency, person, 'inv_new_' + person.userId, 'PENDING', 'OWNER'), sentAt: AGENCY_NOW, expiresAt: AGENCY_NOW + 7 * DAY };
        state.sentInvitations.unshift(created);
        return ok(AgencyInvitationSchema, created);
      },
      revokeInvitation: () => {
        const target = state.sentInvitations.find(item => item.invitationId === params.invitationId);
        if (!target) return error(404, AGENCY_ERROR_CODES.INVITATION_NOT_FOUND);
        if (target.status !== 'PENDING' || !target.allowedActions.includes('REVOKE')) return conflict(AGENCY_ERROR_CODES.INVITATION_UNAVAILABLE);
        if (target.version !== body!.expectedVersion) return stale(target.version);
        Object.assign(target, { status: 'REVOKED', version: target.version + 1, respondedAt: AGENCY_NOW, allowedActions: [] });
        return ok(AgencyInvitationSchema, target);
      },

      // --- Edit the agency -----------------------------------------------------------------------
      submitProfileChange: () => {
        if (!entry.agency || !entry.owner) return error(403, AGENCY_ERROR_CODES.FORBIDDEN);
        if (entry.owner.profileChange?.status === 'PENDING_REVIEW') return conflict(AGENCY_ERROR_CODES.PROFILE_CHANGE_PENDING);
        const change = profileChange(profileFrom(body!, entry.agency.coverUrl), {
          changeId: 'chg_new', agencyId: entry.agency.id, submittedAt: AGENCY_NOW,
          previousProfile: { name: entry.agency.name, coverUrl: entry.agency.coverUrl, intro: entry.agency.intro },
        });
        entry.owner.profileChange = change;
        return ok(AgencyProfileChangeSchema, change);
      },
    };

    const answer = handlers[name]();
    if (hit.route.requiresIdempotencyKey) answered.set(idempotencyKey!, { body: JSON.stringify(body ?? null), answer });
    return send(answer);
  };

  await page.route('**/api/agencies/**', handle);
  await page.route('**/api/player/applications/**', handle);
  await page.route('**/api/player/covers/**', handle);
  await page.route('**/api/uploads/signed', handle);
  await page.route('**/api/uploads/dev-put?**', handle);

  return {
    state,
    calls,
    /** Requests or answers that did not fit the shared contract. Stays empty when client and stand-in both follow it. */
    problems,
    /** The next `times` matching requests answer with this status instead of the normal result. */
    fail(method: string, path: RegExp, status: number, body?: unknown, times = 1) { failures.push({ method, path, status, body, times }); },
    setOffline(value: boolean) { offline = value; },
    writes: () => calls.filter(call => call.method !== 'GET'),
  };
}
