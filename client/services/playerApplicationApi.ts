import { apiUrl } from '@shared/apiClient';
import {
  PLAYER_APPLICATION_API_ROUTES,
  PLAYER_IMAGE_MAX_BYTES,
  PLAYER_IMAGE_MIMES,
  type PlayerApplicationDecisionInput,
  type PlayerApplicationDecisionResponse,
  type PlayerApplicationDetail,
  type PlayerApplicationSubmitInput,
  type PlayerApplicationSubmitResponse,
  type PlayerApplicationType,
  type PlayerApplicationWithdrawResponse,
  type PlayerCenterEntry,
  type PlayerDraftDetail,
  type PlayerGameEdit,
  type PlayerGamePolicy,
  type PlayerGameSummary,
  type PlayerServiceCreateInput,
  type PlayerServiceCreateResponse,
  type PlayerServiceItem,
  type PlayerServicePatchInput,
  type PlayerUploadPurpose,
  type PlayerVoiceRemovalResponse,
} from '@shared/playerApplications';
import { VOICE_MAX_BYTES, VOICE_MIME, VOICE_UPLOAD_PURPOSE } from '@shared/voiceGreeting';
import { AgencyApiError, call } from './agencyApi';

/**
 * Per-game player applications (cards 2 and 3): one application per game, reviewed by the agency
 * owner or the platform. Routes come from `PLAYER_APPLICATION_API_ROUTES`; failures carry the same
 * `AgencyApiError` status semantics as the agency client (0 network, 403 access, 404 missing,
 * 409 state moved on, 422 field).
 */
export const PlayerApiError = AgencyApiError;

type RouteName = keyof typeof PLAYER_APPLICATION_API_ROUTES;

/** Bumped when the player rules text the applicant accepts changes. */
export { PLAYER_RULES_VERSION } from '@shared/playerMessages';

function routePath(name: RouteName, params: Record<string, string> = {}, search: Record<string, string | undefined> = {}) {
  const path = PLAYER_APPLICATION_API_ROUTES[name].path.replace(/:(\w+)/g, (_, key: string) => {
    const value = params[key];
    if (!value) throw new AgencyApiError(0, 'ROUTE_PARAMETER_MISSING');
    return encodeURIComponent(value);
  });
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

function send<T>(token: string, name: RouteName, options: { params?: Record<string, string>; search?: Record<string, string | undefined>; body?: object } = {}) {
  const route = PLAYER_APPLICATION_API_ROUTES[name];
  return call<T>(token, route.method, routePath(name, options.params, options.search), route.method === 'GET' ? undefined : options.body);
}

/** One row of the platform review queue (`GET /api/admin/player/applications`). */
export type PlayerApplicationQueueItem = {
  applicationId: string;
  version: number;
  type: PlayerApplicationType;
  status: PlayerApplicationDetail['status'];
  gameId: string;
  gameName: string;
  submittedAt: number;
  applicant: { userId: string; nickname: string; avatarUrl: string | null };
  membershipId: string | null;
  agencyId?: string | null;
  region?: string;
  decision?: PlayerApplicationDetail['decision'];
  allowedActions: Array<'APPROVE' | 'REJECT'>;
};

/** The applicant reads their own uploads (cover, screenshots) through this auth-gated path. */
export const playerOwnImagePath = (key: string) => routePath('getPrivateImage', { key });

export const playerApplicationApi = {
  /** Where the account stands as a player: not applied, first application pending or refused, approved. */
  center: (token: string) => send<PlayerCenterEntry>(token, 'center'),
  withdraw: (token: string, applicationId: string, expectedVersion: number) =>
    send<PlayerApplicationWithdrawResponse>(token, 'withdrawApplication', { params: { applicationId }, body: { expectedVersion } }),
  myGames: (token: string) => call<{ playerId: string | null; games: PlayerGameSummary[] }>(token, 'GET', '/api/player/me/games'),
  policy: (token: string, gameId: string) => send<PlayerGamePolicy>(token, 'gamePolicy', { params: { gameId } }),
  /** The approved profile of one game, to prefill an edit. */
  gameEdit: (token: string, gameId: string) => send<PlayerGameEdit>(token, 'getGameEdit', { params: { gameId } }),
  /** The restored form after a rejection or withdrawal; 404 when there is none. */
  gameDraft: (token: string, type: PlayerApplicationType, gameId: string) =>
    send<PlayerDraftDetail>(token, 'getGameDraft', { params: { type, gameId } }),
  submit: (token: string, input: PlayerApplicationSubmitInput) =>
    send<PlayerApplicationSubmitResponse>(token, 'submitApplication', { body: input }),
  detail: (token: string, applicationId: string) =>
    send<PlayerApplicationDetail>(token, 'getApplication', { params: { applicationId } }),
  decide: (token: string, applicationId: string, decision: PlayerApplicationDecisionInput) =>
    send<PlayerApplicationDecisionResponse>(token, 'decideApplication', { params: { applicationId }, body: decision }),
  /** Platform only: take the approved recording of this application off its game. */
  removeVoice: (token: string, applicationId: string, reason: string) =>
    send<PlayerVoiceRemovalResponse>(token, 'adminRemoveVoice', { params: { applicationId }, body: { reason } }),
  /** The player's own services, per approved game. Every write carries its own idempotency key. */
  createService: (token: string, gameId: string, input: PlayerServiceCreateInput) =>
    send<PlayerServiceCreateResponse>(token, 'createService', { params: { gameId }, body: input }),
  /** Also pauses (`listed: false`) and relists a service. */
  updateService: (token: string, serviceId: string, input: PlayerServicePatchInput) =>
    send<{ service: PlayerServiceItem; workStatus: string }>(token, 'updateService', { params: { serviceId }, body: input }),
  deleteService: (token: string, serviceId: string) =>
    send<{ deleted: true; serviceId: string; workStatus: string }>(token, 'deleteService', { params: { serviceId } }),
  adminQueue: (token: string, options: { status?: string; cursor?: string } = {}) =>
    send<{ items: PlayerApplicationQueueItem[]; nextCursor: string | null }>(token, 'adminListApplications', { search: options }),

  /** Signed upload of a cover or a game screenshot (the same steps as avatars and agency covers). */
  async uploadImage(token: string, file: File, purpose: PlayerUploadPurpose): Promise<{ key: string }> {
    const field = purpose === 'player_cover' ? 'coverImage' : 'screenshot';
    if (!(PLAYER_IMAGE_MIMES as readonly string[]).includes(file.type) || !file.size || file.size > PLAYER_IMAGE_MAX_BYTES) {
      throw new AgencyApiError(422, 'PLAYER_ATTACHMENT_INVALID', field as never);
    }
    const signed = await call<{ url: string; key: string; maxBytes: number; headers?: { 'If-None-Match'?: string } }>(
      token, 'POST', '/api/uploads/signed', { purpose, mime: file.type });
    if (file.size > signed.maxBytes) throw new AgencyApiError(422, 'PLAYER_ATTACHMENT_INVALID', field as never);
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

  /** Signed upload of a voice greeting already converted to the stored format (see `voiceGreeting.ts`). */
  async uploadVoice(token: string, wav: Blob): Promise<{ key: string }> {
    if (!wav.size || wav.size > VOICE_MAX_BYTES) throw new AgencyApiError(422, 'PLAYER_ATTACHMENT_INVALID', 'voiceGreeting' as never);
    const signed = await call<{ url: string; key: string; maxBytes: number; headers?: { 'If-None-Match'?: string } }>(
      token, 'POST', '/api/uploads/signed', { purpose: VOICE_UPLOAD_PURPOSE, mime: VOICE_MIME });
    const local = signed.url.startsWith('/api/uploads/dev-put?');
    if (!local && !signed.url.startsWith('https://')) throw new AgencyApiError(0, 'UPLOAD_LOCATION_INVALID');
    let upload: Response;
    try {
      upload = await fetch(local ? apiUrl(signed.url) : signed.url, {
        method: 'PUT', body: wav, redirect: 'error',
        headers: local ? { 'Content-Type': VOICE_MIME, Authorization: 'Bearer ' + token }
          : { 'Content-Type': VOICE_MIME, ...(signed.headers?.['If-None-Match'] === '*' ? { 'If-None-Match': '*' } : {}) },
      });
    } catch {
      throw new AgencyApiError(0, 'NETWORK');
    }
    if (!upload.ok) throw new AgencyApiError(upload.status, 'UPLOAD_FAILED');
    return { key: signed.key };
  },
};
