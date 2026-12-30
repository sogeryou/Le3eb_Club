import { apiUrl } from '@shared/apiClient';
import {
  ADMIN_AGENCY_API_ROUTES,
  AGENCY_API_ROUTES,
  AGENCY_COVER_MAX_BYTES,
  AGENCY_COVER_MIMES,
  AGENCY_ERROR_CODES,
  AGENCY_IDEMPOTENCY_HEADER,
  PLAYER_APPLICATION_API_ROUTES,
  type AdminAgencyCreateApplication,
  type AdminAgencyJoinRequest,
  type AdminAgencyLeaveRequest,
  type AdminAgencyProfileChange,
  type AdminAgencySummary,
  type AgencyAdminConfig,
  type AgencyAdminDissolveInput,
  type AgencyAdminTransferOwnerInput,
  type AgencyCreateApplication,
  type AgencyDecisionInput,
  type AgencyEntry,
  type AgencyField,
  type AgencyInvitation,
  type AgencyInvitationCreateInput,
  type AgencyInvitationRespondInput,
  type AgencyInvitationRevokeInput,
  type AgencyJoinRequest,
  type AgencyLeaveAppealInput,
  type AgencyLeaveCreateInput,
  type AgencyLeaveReason,
  type AgencyLeaveRequest,
  type AgencyMember,
  type AgencyMemberFilter,
  type AgencyMembership,
  type AgencyMyApplication,
  type AgencyPage,
  type AgencyPerson,
  type AgencyPlatformLeaveDecisionInput,
  type AgencyPlayerApplication,
  type AgencyProfileChange,
  type AgencyProfileInput,
  type AgencyResubmitCreationInput,
  type AgencySearchResult,
  type AgencyUploadPurpose,
  type AgencyWithdrawInput,
  type PlayerApplicationDecisionInput,
  type PlayerApplicationDetail,
  type PlayerApplicationDecisionResponse,
} from '@shared/agency';

/**
 * Every agency request the web client makes, in one place. Routes, payloads and answers are the
 * ones of the shared contract (shared/agency.ts), served by backend/routes/agencies.ts. Pages still
 * survive a 404 here (an older server, a route that was withdrawn).
 *
 * Failure semantics follow the joint integration note §5.2 and are carried by `AgencyApiError.status`:
 *   0    network failure or timeout — the same request may be retried with the same idempotency key
 *   401/403 the viewer lost access — close the action, do not keep showing cached data
 *   404  not found, or the backend is not deployed — show "could not load" with a retry
 *   409  the state moved on — re-read the latest state, never repeat the action automatically
 *   422  a field is invalid — `field` names it; keep what the user typed
 */
export class AgencyApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly field?: AgencyField) {
    super(code);
  }
}

export const agencyErrorStatus = (error: unknown): number => error instanceof AgencyApiError ? error.status : 0;

const REQUEST_TIMEOUT_MS = 20_000;

/**
 * One idempotency key per write. A write that got no answer keeps its key, so pressing the button
 * again with the same body replays the recorded result instead of acting twice. Any answer, or a
 * changed body, starts a new key.
 */
const unanswered = new Map<string, { key: string; body: string }>();

/** Shared with playerApplicationApi.ts: same failure semantics, same idempotency handling. */
export async function call<T>(token: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: object): Promise<T> {
  const headers = new Headers({ Authorization: 'Bearer ' + token, Accept: 'application/json' });
  const serialized = body === undefined ? undefined : JSON.stringify(body);
  const scope = method + ' ' + path;
  if (method !== 'GET') {
    if (serialized !== undefined) headers.set('Content-Type', 'application/json');
    const kept = unanswered.get(scope);
    const key = kept && kept.body === (serialized ?? '') ? kept.key : crypto.randomUUID();
    unanswered.set(scope, { key, body: serialized ?? '' });
    headers.set(AGENCY_IDEMPOTENCY_HEADER, key);
  }
  let response: Response;
  try {
    response = await fetch(apiUrl(path), { method, headers, body: serialized, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch {
    throw new AgencyApiError(0, 'NETWORK');
  }
  unanswered.delete(scope);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let payload: unknown;
  try { payload = text ? JSON.parse(text) : undefined; } catch { payload = undefined; }
  if (!response.ok) {
    const error = (payload as { error?: unknown } | undefined)?.error;
    const nested = typeof error === 'object' && error !== null
      ? error as { code?: string; details?: { field?: AgencyField } } : undefined;
    throw new AgencyApiError(response.status, nested?.code || (typeof error === 'string' ? error : '') || 'HTTP_' + response.status, nested?.details?.field);
  }
  // A dev server without the routes can answer 200 with the HTML shell; that is not agency data.
  if (payload === undefined || !(response.headers.get('content-type') || '').includes('application/json')) {
    throw new AgencyApiError(response.status, 'INVALID_RESPONSE');
  }
  return payload as T;
}

type RouteName = keyof typeof AGENCY_API_ROUTES;

/** Fills the `:name` segments of a canonical route and appends the query, skipping empty values. */
function routePath(name: RouteName, params: Record<string, string> = {}, search: Record<string, string | undefined> = {}): string {
  const path = AGENCY_API_ROUTES[name].path.replace(/:(\w+)/g, (_, key: string) => {
    const value = params[key];
    if (!value) throw new AgencyApiError(0, 'ROUTE_PARAMETER_MISSING');
    return encodeURIComponent(value);
  });
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

/**
 * One request by its name in the shared contract: the method and path come from
 * `AGENCY_API_ROUTES`, so the client cannot drift from what the backend registers.
 */
function send<T>(token: string, name: RouteName, options: { params?: Record<string, string>; search?: Record<string, string | undefined>; body?: object } = {}): Promise<T> {
  const route = AGENCY_API_ROUTES[name];
  return call<T>(token, route.method, routePath(name, options.params, options.search), route.method === 'GET' ? undefined : options.body);
}

export const agencyApi = {
  // --- Entry and the non-member side -------------------------------------------------------------
  entry: (token: string) => send<AgencyEntry>(token, 'entry'),
  /** Agency ID (exact), name (fuzzy) or the owner's public ID. Same region, active agencies only. */
  search: (token: string, q: string, cursor?: string) =>
    send<AgencyPage<AgencySearchResult>>(token, 'search', { search: { q, cursor } }),
  myApplications: (token: string, cursor?: string) =>
    send<AgencyPage<AgencyMyApplication>>(token, 'myApplications', { search: { cursor } }),
  myInvitations: (token: string) => send<AgencyPage<AgencyInvitation>>(token, 'myInvitations'),

  submitCreation: (token: string, input: AgencyProfileInput) =>
    send<AgencyCreateApplication>(token, 'submitCreation', { body: input }),
  /** Edit a rejected creation and send it for review again. */
  resubmitCreation: (token: string, applicationId: string, expectedVersion: number, input: AgencyProfileInput) =>
    send<AgencyCreateApplication>(token, 'resubmitCreation', { params: { applicationId }, body: { ...input, expectedVersion } satisfies AgencyResubmitCreationInput }),
  withdrawCreation: (token: string, applicationId: string, expectedVersion: number) =>
    send<AgencyCreateApplication>(token, 'withdrawCreation', { params: { applicationId }, body: { expectedVersion } satisfies AgencyWithdrawInput }),

  applyToJoin: (token: string, agencyId: string) =>
    send<AgencyJoinRequest>(token, 'applyToJoin', { params: { agencyId }, body: {} }),
  withdrawJoinRequest: (token: string, applicationId: string, expectedVersion: number) =>
    send<AgencyJoinRequest>(token, 'withdrawJoinRequest', { params: { applicationId }, body: { expectedVersion } satisfies AgencyWithdrawInput }),

  respondToInvitation: (token: string, invitationId: string, action: AgencyInvitationRespondInput['action'], expectedVersion: number) =>
    send<AgencyInvitation>(token, 'respondToInvitation', { params: { invitationId }, body: { action, expectedVersion } satisfies AgencyInvitationRespondInput }),

  // --- Members -----------------------------------------------------------------------------------
  /** Members never see another member's orders, income, wallet or customers; the list is identity only. */
  members: (token: string, agencyId: string, options: { q?: string; filter?: AgencyMemberFilter; cursor?: string } = {}) =>
    send<AgencyPage<AgencyMember>>(token, 'members', {
      params: { agencyId },
      search: { q: options.q, filter: options.filter && options.filter !== 'ALL' ? options.filter : undefined, cursor: options.cursor },
    }),
  /** The membership ID pins the removal to this very join, not to whoever holds the account later. */
  removeMember: (token: string, agencyId: string, membershipId: string) =>
    send<AgencyMembership>(token, 'removeMember', { params: { agencyId, membershipId } }),

  // --- Leaving -----------------------------------------------------------------------------------
  requestLeave: (token: string, agencyId: string, input: { reasonCode: AgencyLeaveReason; note: string }) =>
    send<AgencyLeaveRequest>(token, 'requestLeave', { params: { agencyId }, body: input satisfies AgencyLeaveCreateInput }),
  withdrawLeave: (token: string, requestId: string, expectedVersion: number) =>
    send<AgencyLeaveRequest>(token, 'withdrawLeave', { params: { requestId }, body: { expectedVersion } satisfies AgencyWithdrawInput }),
  /** After the owner refused: hand the same request, with its history, to the platform. */
  appealLeave: (token: string, requestId: string, expectedVersion: number) =>
    send<AgencyLeaveRequest>(token, 'appealLeave', { params: { requestId }, body: { expectedVersion } satisfies AgencyLeaveAppealInput }),

  // --- Owner: the three review queues --------------------------------------------------------------
  joinRequests: (token: string, agencyId: string, cursor?: string) =>
    send<AgencyPage<AgencyJoinRequest>>(token, 'joinRequests', { params: { agencyId }, search: { status: 'PENDING_REVIEW', cursor } }),
  decideJoinRequest: (token: string, applicationId: string, decision: AgencyDecisionInput) =>
    send<AgencyJoinRequest>(token, 'decideJoinRequest', { params: { applicationId }, body: decision }),

  /** The decision endpoint is the one the platform back office uses; the server derives who is deciding. */
  playerApplications: (token: string, agencyId: string, cursor?: string) =>
    send<AgencyPage<AgencyPlayerApplication>>(token, 'playerApplications', { params: { agencyId }, search: { status: 'PENDING_REVIEW', cursor } }),
  /** What the member sent: game details, screenshots (private paths) and services. 403 once the owner may no longer review it. */
  playerApplicationDetail: (token: string, applicationId: string) =>
    call<PlayerApplicationDetail>(token, 'GET', PLAYER_APPLICATION_API_ROUTES.getApplication.path.replace(':applicationId', encodeURIComponent(applicationId))),
  decidePlayerApplication: (token: string, applicationId: string, decision: PlayerApplicationDecisionInput) =>
    send<PlayerApplicationDecisionResponse>(token, 'decidePlayerApplication', { params: { applicationId }, body: decision }),

  leaveRequests: (token: string, agencyId: string, cursor?: string) =>
    send<AgencyPage<AgencyLeaveRequest>>(token, 'leaveRequests', { params: { agencyId }, search: { status: 'WAITING_OWNER', cursor } }),
  decideLeaveRequest: (token: string, requestId: string, decision: AgencyDecisionInput) =>
    send<AgencyLeaveRequest>(token, 'decideLeaveRequest', { params: { requestId }, body: decision }),

  // --- Owner: invitations ------------------------------------------------------------------------
  invitations: (token: string, agencyId: string, cursor?: string) =>
    send<AgencyPage<AgencyInvitation>>(token, 'invitations', { params: { agencyId }, search: { cursor } }),
  /** Look a user of the same region up by public ID, to check avatar and nickname before inviting. */
  findInvitee: (token: string, agencyId: string, userId: string) =>
    send<AgencyPerson>(token, 'findInvitee', { params: { agencyId, userId } }),
  invite: (token: string, agencyId: string, userId: string) =>
    send<AgencyInvitation>(token, 'invite', { params: { agencyId }, body: { userId } satisfies AgencyInvitationCreateInput }),
  /** Take back an invitation nobody has answered yet. Offered only when the invitation allows REVOKE. */
  revokeInvitation: (token: string, invitationId: string, expectedVersion: number) =>
    send<AgencyInvitation>(token, 'revokeInvitation', { params: { invitationId }, body: { expectedVersion } satisfies AgencyInvitationRevokeInput }),

  // --- Owner: edit the agency --------------------------------------------------------------------
  submitProfileChange: (token: string, agencyId: string, input: AgencyProfileInput) =>
    send<AgencyProfileChange>(token, 'submitProfileChange', { params: { agencyId }, body: input }),

  /**
   * Cover upload over the project's existing signed-upload route (same steps as avatars and report
   * images). The contract names the `agency_cover` purpose; until the upload route registers it this
   * throws and the form says the cover could not be uploaded. Nothing is stored anywhere else.
   */
  async uploadCover(token: string, file: File): Promise<{ key: string }> {
    if (!(AGENCY_COVER_MIMES as readonly string[]).includes(file.type) || !file.size || file.size > AGENCY_COVER_MAX_BYTES) {
      throw new AgencyApiError(422, AGENCY_ERROR_CODES.COVER_INVALID, 'cover');
    }
    const signed = await call<{ url: string; key: string; maxBytes: number; headers?: { 'If-None-Match'?: string } }>(
      token, 'POST', '/api/uploads/signed', { purpose: 'agency_cover' satisfies AgencyUploadPurpose, mime: file.type });
    if (file.size > signed.maxBytes) throw new AgencyApiError(422, AGENCY_ERROR_CODES.COVER_INVALID, 'cover');
    const local = signed.url.startsWith('/api/uploads/dev-put?');
    if (!local && !signed.url.startsWith('https://')) throw new AgencyApiError(0, 'UPLOAD_LOCATION_INVALID');
    let upload: Response;
    try {
      upload = await fetch(local ? apiUrl(signed.url) : signed.url, {
        method: 'PUT', body: file, redirect: 'error',
        headers: local ? { 'Content-Type': file.type, Authorization: 'Bearer ' + token }
          : { 'Content-Type': file.type, ...(signed.headers?.['If-None-Match'] === '*' ? { 'If-None-Match': '*' } : {}) },
      });
    } catch {
      throw new AgencyApiError(0, 'NETWORK');
    }
    if (!upload.ok) throw new AgencyApiError(upload.status, 'UPLOAD_FAILED');
    return { key: signed.key };
  },
};

type AdminRouteName = keyof typeof ADMIN_AGENCY_API_ROUTES;
type QueueOptions = { status?: string; cursor?: string };
function adminItemPath(name: AdminRouteName, parameter: string, id: string) {
  return ADMIN_AGENCY_API_ROUTES[name].path.replace(parameter, () => encodeURIComponent(id));
}
function adminPath(name: AdminRouteName, agencyId?: string, search: Record<string, string | undefined> = {}) {
  const path = ADMIN_AGENCY_API_ROUTES[name].path.replace(':agencyId', () => {
    if (!agencyId) throw new AgencyApiError(0, 'ROUTE_PARAMETER_MISSING');
    return encodeURIComponent(agencyId);
  });
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

/**
 * Platform guild management (super admins only; anyone else gets 403). Transfer and dissolve carry
 * the version the admin was looking at and a required reason; each write has its own idempotency key.
 */
export const agencyAdminApi = {
  provision: (token: string, input: { ownerId: string; name: string; intro: string }) =>
    call<AdminAgencySummary>(token, 'POST', adminPath('provision'), input),
  agencies: (token: string, options: { q?: string; status?: string; cursor?: string } = {}) =>
    call<AgencyPage<AdminAgencySummary>>(token, 'GET', adminPath('listAgencies', undefined, options)),
  members: (token: string, agencyId: string, cursor?: string) =>
    call<AgencyPage<AgencyMember>>(token, 'GET', adminPath('listMembers', agencyId, { cursor })),
  /** Read-only audit: invitations are never approved by the platform. */
  invitations: (token: string, agencyId: string, cursor?: string) =>
    call<AgencyPage<AgencyInvitation>>(token, 'GET', adminPath('listInvitations', undefined, { agencyId, cursor })),
  transferOwner: (token: string, agencyId: string, input: AgencyAdminTransferOwnerInput) =>
    call<AdminAgencySummary>(token, 'POST', adminPath('transferOwner', agencyId), input),
  dissolve: (token: string, agencyId: string, input: AgencyAdminDissolveInput) =>
    call<AdminAgencySummary>(token, 'POST', adminPath('dissolveAgency', agencyId), input),
  // Platform review queues. Each list takes an optional status and a cursor.
  createApplications: (token: string, options: QueueOptions = {}) =>
    call<AgencyPage<AdminAgencyCreateApplication>>(token, 'GET', adminPath('listCreateApplications', undefined, options)),
  decideCreateApplication: (token: string, applicationId: string, input: AgencyDecisionInput) =>
    call<AdminAgencyCreateApplication>(token, 'POST', adminItemPath('decideCreateApplication', ':applicationId', applicationId), input),
  profileChanges: (token: string, options: QueueOptions = {}) =>
    call<AgencyPage<AdminAgencyProfileChange>>(token, 'GET', adminPath('listProfileChanges', undefined, options)),
  decideProfileChange: (token: string, changeId: string, input: AgencyDecisionInput) =>
    call<AgencyProfileChange>(token, 'POST', adminItemPath('decideProfileChange', ':changeId', changeId), input),
  joinRequests: (token: string, options: QueueOptions = {}) =>
    call<AgencyPage<AdminAgencyJoinRequest>>(token, 'GET', adminPath('listJoinRequests', undefined, options)),
  decideJoinRequest: (token: string, applicationId: string, input: AgencyDecisionInput) =>
    call<AgencyJoinRequest>(token, 'POST', adminItemPath('decideJoinRequest', ':applicationId', applicationId), input),
  leaveRequests: (token: string, options: QueueOptions = {}) =>
    call<AgencyPage<AdminAgencyLeaveRequest>>(token, 'GET', adminPath('listLeaveRequests', undefined, options)),
  decideLeaveRequest: (token: string, requestId: string, input: AgencyPlatformLeaveDecisionInput) =>
    call<AgencyLeaveRequest>(token, 'POST', adminItemPath('decideLeaveRequest', ':requestId', requestId), input),
  config: (token: string) => call<AgencyAdminConfig>(token, 'GET', adminPath('getConfig')),
  /** Only the leave cooldown can be changed here; the server refuses commission fields on this route. */
  updateCooldown: (token: string, input: { leaveCooldownDays: number; reason: string }) =>
    call<AgencyAdminConfig>(token, 'PATCH', adminPath('updateConfig'), input),
};
