import { apiUrl } from '@shared/apiClient';
import {
  AGENCY_COVER_MAX_BYTES,
  AGENCY_COVER_MIMES,
  type AgencyCreateApplication,
  type AgencyEntry,
  type AgencyField,
  type AgencyInvitation,
  type AgencyJoinRequest,
  type AgencyLeaveReason,
  type AgencyLeaveRequest,
  type AgencyMember,
  type AgencyMemberFilter,
  type AgencyMyApplication,
  type AgencyPage,
  type AgencyPerson,
  type AgencyPlayerApplication,
  type AgencyProfileChange,
  type AgencyProfileInput,
  type AgencySearchResult,
} from '@shared/agency';

/**
 * Every agency request the web client makes, in one place. The routes are a DRAFT (see
 * shared/agency.ts): no backend serves them yet, so pages must survive a 404 here.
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

async function call<T>(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object): Promise<T> {
  const headers = new Headers({ Authorization: 'Bearer ' + token, Accept: 'application/json' });
  const serialized = body === undefined ? undefined : JSON.stringify(body);
  const scope = method + ' ' + path;
  if (method !== 'GET') {
    if (serialized !== undefined) headers.set('Content-Type', 'application/json');
    const kept = unanswered.get(scope);
    const key = kept && kept.body === (serialized ?? '') ? kept.key : crypto.randomUUID();
    unanswered.set(scope, { key, body: serialized ?? '' });
    headers.set('Idempotency-Key', key);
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

const root = '/api/agencies';
const id = encodeURIComponent;
const query = (params: Record<string, string | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  const text = search.toString();
  return text ? '?' + text : '';
};

type Decision = { action: 'APPROVE' | 'REJECT'; expectedVersion: number; reason?: string };

export const agencyApi = {
  // --- Entry and the non-member side -------------------------------------------------------------
  entry: (token: string) => call<AgencyEntry>(token, 'GET', `${root}/me`),
  /** Agency ID (exact), name (fuzzy) or the owner's public ID. Same region only. */
  search: (token: string, q: string) => call<AgencyPage<AgencySearchResult>>(token, 'GET', `${root}/search${query({ q })}`),
  myApplications: (token: string, cursor?: string) =>
    call<AgencyPage<AgencyMyApplication>>(token, 'GET', `${root}/me/applications${query({ cursor })}`),
  myInvitations: (token: string) => call<AgencyPage<AgencyInvitation>>(token, 'GET', `${root}/me/invitations`),

  submitCreation: (token: string, input: AgencyProfileInput) =>
    call<AgencyCreateApplication>(token, 'POST', `${root}/applications`, input),
  /** Edit a rejected creation and send it for review again. */
  resubmitCreation: (token: string, applicationId: string, expectedVersion: number, input: AgencyProfileInput) =>
    call<AgencyCreateApplication>(token, 'PUT', `${root}/applications/${id(applicationId)}`, { ...input, expectedVersion }),
  withdrawCreation: (token: string, applicationId: string, expectedVersion: number) =>
    call<AgencyCreateApplication>(token, 'POST', `${root}/applications/${id(applicationId)}/withdraw`, { expectedVersion }),

  applyToJoin: (token: string, agencyId: string) =>
    call<AgencyJoinRequest>(token, 'POST', `${root}/${id(agencyId)}/join-requests`, {}),
  withdrawJoinRequest: (token: string, applicationId: string, expectedVersion: number) =>
    call<AgencyJoinRequest>(token, 'POST', `${root}/join-requests/${id(applicationId)}/withdraw`, { expectedVersion }),

  respondToInvitation: (token: string, invitationId: string, action: 'ACCEPT' | 'DECLINE', expectedVersion: number) =>
    call<AgencyInvitation>(token, 'POST', `${root}/invitations/${id(invitationId)}/respond`, { action, expectedVersion }),

  // --- Members -----------------------------------------------------------------------------------
  /** Members never see another member's orders, income, wallet or customers; the list is identity only. */
  members: (token: string, agencyId: string, options: { q?: string; filter?: AgencyMemberFilter; cursor?: string } = {}) =>
    call<AgencyPage<AgencyMember>>(token, 'GET', `${root}/${id(agencyId)}/members${query({
      q: options.q, filter: options.filter && options.filter !== 'ALL' ? options.filter : undefined, cursor: options.cursor,
    })}`),
  /** The membership ID pins the removal to this very join, not to whoever holds the account later. */
  removeMember: (token: string, agencyId: string, membershipId: string) =>
    call<void>(token, 'DELETE', `${root}/${id(agencyId)}/members/${id(membershipId)}`),

  // --- Leaving -----------------------------------------------------------------------------------
  requestLeave: (token: string, agencyId: string, input: { reasonCode: AgencyLeaveReason; note: string }) =>
    call<AgencyLeaveRequest>(token, 'POST', `${root}/${id(agencyId)}/leave-requests`, input),
  withdrawLeave: (token: string, requestId: string, expectedVersion: number) =>
    call<AgencyLeaveRequest>(token, 'POST', `${root}/leave-requests/${id(requestId)}/withdraw`, { expectedVersion }),
  /** After the owner refused: hand the same request, with its history, to the platform. */
  appealLeave: (token: string, requestId: string, expectedVersion: number) =>
    call<AgencyLeaveRequest>(token, 'POST', `${root}/leave-requests/${id(requestId)}/appeal`, { expectedVersion }),

  // --- Owner: the three review queues --------------------------------------------------------------
  joinRequests: (token: string, agencyId: string, cursor?: string) =>
    call<AgencyPage<AgencyJoinRequest>>(token, 'GET', `${root}/${id(agencyId)}/join-requests${query({ status: 'PENDING_REVIEW', cursor })}`),
  decideJoinRequest: (token: string, applicationId: string, decision: Decision) =>
    call<AgencyJoinRequest>(token, 'POST', `${root}/join-requests/${id(applicationId)}/decision`, decision),

  /** Routes from the joint note §4; the decision endpoint is shared with the platform back office. */
  playerApplications: (token: string, agencyId: string, cursor?: string) =>
    call<AgencyPage<AgencyPlayerApplication>>(token, 'GET', `${root}/${id(agencyId)}/player-applications${query({ status: 'PENDING_REVIEW', cursor })}`),
  decidePlayerApplication: (token: string, applicationId: string, decision: Decision) =>
    call<AgencyPlayerApplication>(token, 'POST', `/api/player/applications/${id(applicationId)}/decision`, decision),

  leaveRequests: (token: string, agencyId: string, cursor?: string) =>
    call<AgencyPage<AgencyLeaveRequest>>(token, 'GET', `${root}/${id(agencyId)}/leave-requests${query({ status: 'WAITING_OWNER', cursor })}`),
  decideLeaveRequest: (token: string, requestId: string, decision: Decision) =>
    call<AgencyLeaveRequest>(token, 'POST', `${root}/leave-requests/${id(requestId)}/decision`, decision),

  // --- Owner: invitations ------------------------------------------------------------------------
  invitations: (token: string, agencyId: string, cursor?: string) =>
    call<AgencyPage<AgencyInvitation>>(token, 'GET', `${root}/${id(agencyId)}/invitations${query({ cursor })}`),
  /** Look a user of the same region up by public ID, to check avatar and nickname before inviting. */
  findInvitee: (token: string, agencyId: string, userId: string) =>
    call<AgencyPerson>(token, 'GET', `${root}/${id(agencyId)}/invitees/${id(userId)}`),
  invite: (token: string, agencyId: string, userId: string) =>
    call<AgencyInvitation>(token, 'POST', `${root}/${id(agencyId)}/invitations`, { userId }),

  // --- Owner: edit the agency --------------------------------------------------------------------
  submitProfileChange: (token: string, agencyId: string, input: AgencyProfileInput) =>
    call<AgencyProfileChange>(token, 'POST', `${root}/${id(agencyId)}/profile-changes`, input),

  /**
   * Cover upload over the project's existing signed-upload route (same steps as avatars and report
   * images). The `agency_cover` purpose does not exist on the server yet: until it does this throws
   * and the form says the cover could not be uploaded. Nothing is stored anywhere else.
   */
  async uploadCover(token: string, file: File): Promise<{ key: string }> {
    if (!(AGENCY_COVER_MIMES as readonly string[]).includes(file.type) || !file.size || file.size > AGENCY_COVER_MAX_BYTES) {
      throw new AgencyApiError(422, 'AGENCY_COVER_INVALID', 'cover');
    }
    const signed = await call<{ url: string; key: string; maxBytes: number; headers?: { 'If-None-Match'?: string } }>(
      token, 'POST', '/api/uploads/signed', { purpose: 'agency_cover', mime: file.type });
    if (file.size > signed.maxBytes) throw new AgencyApiError(422, 'AGENCY_COVER_INVALID', 'cover');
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
