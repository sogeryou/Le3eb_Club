import { randomUUID } from 'node:crypto';
import type express from 'express';
import {
  PLAYER_APPLICATION_API_ROUTES as routes, PLAYER_APPLICATION_ERROR_CODES as E,
  playerApplicationNotificationDedupeKey, PlayerDraftSaveInputSchema, PlayerApplicationSubmitInputSchema, PlayerApplicationWithdrawInputSchema,
  PlayerApplicationDecisionInputSchema, PlayerVoiceRemovalInputSchema, type PlayerApplicationErrorCode, type PlayerDraftSaveInput,
  type PlayerGameEdit, type PlayerApplicationDecisionInput, type PlayerApplicationDetail, type PlayerDraftResponse,
} from '../../shared/playerApplications.js';
import { cleanPlayStyle } from '../../shared/gameOptions.js';
import { AGENCY_API_ROUTES } from '../../shared/agency.js';
import type { AppContext } from '../app/context.js';
import { resolveGamePolicy } from '../domain/companionProfile.js';
import {
  coverPath, ownsApplication, publish, qualificationConflict, reviewSource, transitionConflict, validateForm,
  type ApplicationRow, type DraftRow,
} from '../domain/playerApplications.js';
import { mimeFor, ownedImage, readPlayerImage } from '../storage/playerImages.js';
import { ownedVoice, readVoice } from '../storage/playerVoice.js';
import { liveVoiceGame, notifyVoiceRemoved, releaseVoices, voiceIsPublic } from '../domain/voiceGreeting.js';
import { applicationVoicePath, VOICE_MIME, voiceKeyOwner } from '../../shared/voiceGreeting.js';
import { rejectIfWordlistBlocked } from '../domain/contentWordlist.js';
import { playerWrites } from './playerWrites.js';

const actor = (req: express.Request) => (req as express.Request & { authUserId: string }).authUserId;
const pending = (r: ApplicationRow) => r.status === 'PENDING_REVIEW';
const draftSummary = (d: DraftRow): PlayerDraftResponse => ({
  draftId: d.draftId, version: d.version, type: d.form.type, gameId: d.form.gameId,
  step: d.form.step, savedAt: d.savedAt, status: 'DRAFT',
});

function summary(ctx: AppContext, row: ApplicationRow, viewer: string) {
  const user = ctx.getUserById(row.userId);
  return {
    applicationId: row.id, version: row.version, type: row.form.type, status: row.status,
    gameId: row.form.gameId, gameName: row.gameName, submittedAt: row.submittedAt,
    applicant: { userId: row.userId, nickname: user?.username || 'Deleted user', avatarUrl: ctx.getUserById(viewer)?.adminRoleTemplate === 'CONTENT_ADMIN' ? null : user?.avatarUrl ?? null },
    membershipId: row.membershipId ?? null, decision: row.decision ?? null,
    allowedActions: pending(row) && reviewSource(ctx, viewer, row) ? ['APPROVE', 'REJECT'] as const : [],
  };
}

/** The platform may take a recording down while it is the approved, public one of its game. */
const voiceRemovable = (ctx: AppContext, row: ApplicationRow, viewer: string) => row.status === 'APPROVED' &&
  !!liveVoiceGame(ctx, row.userId, row.form.gameId, row.form.presentation.voiceGreeting?.audioKey) &&
  reviewSource(ctx, viewer, row) === 'PLATFORM';
/**
 * A reviewer hears the recording while the application is pending, and the platform also while it
 * is the public recording of the game (so it can be checked before a takedown); the applicant, their own.
 */
const voiceReadable = (ctx: AppContext, row: ApplicationRow, viewer: string) =>
  viewer === row.userId || pending(row) || voiceRemovable(ctx, row, viewer);

/** Safari asks for byte ranges before it plays anything, so a plain 200 is not enough. */
function sendVoice(req: express.Request, res: express.Response, bytes: Buffer) {
  const size = bytes.length;
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store' }).type(VOICE_MIME);
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.get('Range') ?? '');
  if (!range || (!range[1] && !range[2])) return res.send(bytes);
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end || start >= size) return res.status(416).set('Content-Range', `bytes */${size}`).end();
  return res.status(206).set('Content-Range', `bytes ${start}-${end}/${size}`).send(bytes.subarray(start, end + 1));
}

function detail(ctx: AppContext, row: ApplicationRow, viewer: string): PlayerApplicationDetail {
  const { screenshotKeys = [], ...gameDetails } = row.form.gameDetails;
  if (ctx.getUserById(viewer)?.adminRoleTemplate === 'CONTENT_ADMIN') delete gameDetails.gameAccountId;
  const presentation = row.form.presentation;
  const own = viewer === row.userId;
  const base = summary(ctx, row, viewer);
  const voice = presentation.voiceGreeting;
  return {
    ...base, agencyId: row.agencyId ?? null, region: row.region,
    viewerScope: own ? 'APPLICANT' : reviewSource(ctx, viewer, row) === 'PLATFORM' ? 'PLATFORM_ADMIN' : 'AGENCY_OWNER',
    allowedActions: own ? pending(row) ? ['WITHDRAW'] : row.status === 'REJECTED' ? ['RESUBMIT'] : [] : [...base.allowedActions],
    gameDetails: { ...gameDetails, evidenceAttachments: screenshotKeys.map((key, index) => ({
      attachmentId: String(index), mime: mimeFor(key),
      accessPath: '/api/player/applications/' + row.id + '/evidence/' + index,
    })) },
    presentation: { coverUrl: coverPath(presentation.coverImageKey!), coverIntro: presentation.coverIntro,
      voiceGreeting: voice?.audioKey && voiceReadable(ctx, row, viewer)
        ? { durationSec: voice.durationSec, accessPath: applicationVoicePath(row.id),
          ...(voiceRemovable(ctx, row, viewer) ? { removable: true } : {}) } : null },
    services: row.form.services ?? [],
  };
}

export function registerPlayerApplicationRoutes(app: express.Application, ctx: AppContext) {
  const { authMiddleware: auth, playerApplications: rows, playerDrafts: drafts, sendError } = ctx;
  const write = playerWrites(ctx);
  const find = (req: express.Request) => rows.find(r => r.id === req.params.applicationId);
  const canSee = (id: string, r: ApplicationRow) => !ctx.getUserById(r.userId)?.deletion &&
    (id === r.userId || !!reviewSource(ctx, id, r));
  const fail = (res: express.Response, code: PlayerApplicationErrorCode, field?: string, message?: string): undefined => {
    const status = code === E.SUSPENDED || code === E.SELF_REVIEW_FORBIDDEN || code === E.REVIEW_PERMISSION_LOST ? 403 : code.endsWith('_NOT_FOUND') ? 404 :
      code === E.VALIDATION_FAILED || code === E.REASON_REQUIRED || code === E.ATTACHMENT_INVALID ? 422 : 409;
    sendError(res, status, code, message ?? code, field ? { field } : undefined);
  };
  const slot = (id: string, form: Pick<PlayerDraftSaveInput, 'gameId' | 'type'>) =>
    drafts.find(d => d.userId === id && d.form.type === form.type && d.form.gameId === form.gameId);
  const blocked = (id: string, form: PlayerDraftSaveInput | ApplicationRow['form']) =>
    qualificationConflict(ctx, id, form) ?? (rows.some(r => r.userId === id && pending(r) &&
      (r.form.type === 'FIRST_PLAYER' || r.form.gameId === form.gameId))
      ? form.type === 'FIRST_PLAYER' ? E.FIRST_APPLICATION_PENDING : E.GAME_APPLICATION_PENDING : undefined);

  app.use([routes.getGameDraft.path, routes.getGameEdit.path, routes.getPrivateImage.path, '/api/player/me/voice',
    '/api/player/applications', '/api/player/drafts', '/api/player/covers',
    routes.adminListApplications.path, AGENCY_API_ROUTES.playerApplications.path], (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  app.get(routes.getGameDraft.path, auth, (req, res) => {
    const draft = drafts.find(d => d.userId === actor(req) && d.form.type === req.params.type &&
      d.form.gameId === req.params.gameId);
    if (!draft) return fail(res, E.DRAFT_NOT_FOUND);
    res.json({ ...draftSummary(draft), form: draft.form });
  });

  app.get(routes.getPrivateImage.path, auth, async (req, res) => {
    const id = actor(req);
    const key = req.params.key;
    const purpose = ownedImage(key, id, 'player_cover') ? 'player_cover' : 'player_game_screenshot';
    const references = (r: DraftRow | ApplicationRow) => r.userId === id &&
      (purpose === 'player_cover' ? r.form.presentation?.coverImageKey === key :
        r.form.gameDetails?.screenshotKeys?.includes(key));
    const allowed = () => !ctx.getUserById(id)?.deletion && ownedImage(key, id, purpose) &&
      (drafts.some(references) || rows.some(references));
    if (!allowed()) return res.sendStatus(404);
    const file = await readPlayerImage(key, id, purpose);
    if (!file || !allowed()) return res.sendStatus(404);
    res.set('X-Content-Type-Options', 'nosniff').type(file.mime).send(file.bytes);
  });

  app.get(routes.getOwnVoice.path, auth, async (req, res) => {
    const id = actor(req);
    const key = req.params.key;
    const references = (r: DraftRow | ApplicationRow) => r.userId === id && r.form.presentation?.voiceGreeting?.audioKey === key;
    const allowed = () => !ctx.getUserById(id)?.deletion && ownedVoice(key, id) && (drafts.some(references) || rows.some(references) ||
      ctx.companionGames.some(g => g.userId === id && g.status === 'APPROVED' && g.voiceGreeting?.audioKey === key));
    if (!allowed()) return res.sendStatus(404);
    const file = await readVoice(key, id);
    if (!file || !allowed()) return res.sendStatus(404);
    sendVoice(req, res, file.bytes);
  });

  // An approved greeting: anyone may play it, signed in or not. Checked again once the file is read,
  // so a removal, suspension or replacement that lands meanwhile is not served.
  app.get(routes.getVoice.path, async (req, res) => {
    const key = req.params.key;
    const userId = voiceKeyOwner(key);
    if (!userId || !voiceIsPublic(ctx, key, userId)) return res.sendStatus(404);
    const file = await readVoice(key, userId);
    if (!file || !voiceIsPublic(ctx, key, userId)) return res.sendStatus(404);
    sendVoice(req, res, file.bytes);
  });

  app.get(routes.getGameEdit.path, auth, (req, res) => {
    const id = actor(req);
    const player = ctx.companions.find(c => c.userId === id && c.status === 'APPROVED');
    const game = player && ctx.companionGames.find(g => g.companionId === player.id && g.userId === id &&
      g.gameId === req.params.gameId && g.status === 'APPROVED');
    if (!game) return fail(res, E.GAME_NOT_FOUND);
    // A pending/rejected edit must never replace the approved evidence during prefill.
    const approved = rows.find(r => r.userId === id && r.form.gameId === game.gameId && r.status === 'APPROVED');
    const result: PlayerGameEdit = {
      gameId: game.gameId, approvedProfileVersion: game.approvedProfileVersion,
      gameDetails: {
        gameAccountId: game.gameAccountId ?? null, rank: game.rank ?? null, role: game.role ?? null,
        server: game.server ?? null, platform: game.platform ?? null, style: game.style ?? null,
        introduction: game.introduction,
        screenshotKeys: (approved?.form.gameDetails.screenshotKeys ?? []).filter(k => ownedImage(k, id, 'player_game_screenshot')),
      },
      presentation: {
        coverImageKey: game.coverImageKey && ownedImage(game.coverImageKey, id, 'player_cover') ? game.coverImageKey : null,
        coverIntro: game.coverIntro,
        voiceGreeting: game.voiceGreeting?.audioKey && ownedVoice(game.voiceGreeting.audioKey, id)
          ? { durationSec: game.voiceGreeting.durationSec, audioKey: game.voiceGreeting.audioKey } : null,
      },
    };
    res.json(result);
  });

  app.get(routes.getDraft.path, auth, (req, res) => {
    const draft = drafts.find(d => d.userId === actor(req) && d.draftId === req.params.draftId);
    if (!draft) return fail(res, E.DRAFT_NOT_FOUND);
    res.json({ ...draftSummary(draft), form: draft.form });
  });

  app.put(routes.saveDraft.path, auth, (req, res) => {
    const id = actor(req);
    const draftId = req.params.draftId;
    const parsed = PlayerDraftSaveInputSchema.safeParse(req.body);
    if (!parsed.success || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(draftId)) return fail(res, E.VALIDATION_FAILED);
    const { expectedVersion, ...form } = parsed.data;
    const replaced = drafts.find(d => d.userId === id && d.draftId === draftId)?.form.presentation?.voiceGreeting?.audioKey;
    write(req, res, 'player.draft', { draftId, ...parsed.data }, () => {
      const old = drafts.find(d => d.userId === id && d.draftId === draftId);
      const keys = form.gameDetails?.screenshotKeys ?? [];
      const cover = form.presentation?.coverImageKey;
      const voice = form.presentation?.voiceGreeting?.audioKey;
      if ((cover && !ownedImage(cover, id, 'player_cover')) || keys.some(k => !ownedImage(k, id, 'player_game_screenshot')) ||
        (voice && !ownedVoice(voice, id))) {
        return fail(res, E.ATTACHMENT_INVALID);
      }
      if (old !== slot(id, form) || expectedVersion !== old?.version) return fail(res, E.VERSION_CONFLICT);
      const conflict = blocked(id, form);
      if (conflict) return fail(res, conflict);
      const region = ctx.getUserById(id)?.region;
      if (!region || resolveGamePolicy(form.gameId, region, ctx.gamePolicies)?.gameId !== form.gameId) return fail(res, E.GAME_NOT_FOUND);
      const draft = { id: old?.id ?? randomUUID(), userId: id, draftId, version: (old?.version ?? 0) + 1, savedAt: Date.now(), form };
      if (old) Object.assign(old, draft);
      else drafts.push(draft);
      return { status: 200, body: draftSummary(draft) };
    });
    void releaseVoices(ctx, id, [replaced]);
  });

  app.post(routes.submitApplication.path, auth, async (req, res) => {
    const id = actor(req);
    const parsed = PlayerApplicationSubmitInputSchema.safeParse(req.body);
    if (!parsed.success) return fail(res, E.VALIDATION_FAILED, String(parsed.error.issues[0].path.at(-1)));
    const form = parsed.data;
    const p = form.presentation;
    const reused = p.reusedCoverFromGameId;
    const source = () => ctx.companionGames.find(g => g.userId === id && g.status === 'APPROVED' && g.gameId === reused);
    const cover = reused ? source()?.coverImageKey : p.coverImageKey;
    const screenshots = form.gameDetails.screenshotKeys ?? [];
    const initialMembership = ctx.playerMembership?.(id);
    // Finish all I/O before checking the version and writing to the single-process JSON store.
    const validCover = cover && !(reused && p.coverImageKey) && !!(await readPlayerImage(cover, id, 'player_cover'));
    const validScreens = (await Promise.all(screenshots.map(key => readPlayerImage(key, id, 'player_game_screenshot')))).every(Boolean);
    // The stored file decides: real WAV, real size, real duration. What the client reported is replaced.
    const voice = p.voiceGreeting?.audioKey ? await readVoice(p.voiceGreeting.audioKey, id) : null;
    const draftVoice = slot(id, form)?.form.presentation?.voiceGreeting?.audioKey;
    write(req, res, 'player.submit', form, () => {
      const user = ctx.getUserById(id);
      if (!user?.region || user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD') return fail(res, E.SUSPENDED);
      const conflict = blocked(id, form);
      if (conflict) return fail(res, conflict);
      const draft = slot(id, form);
      if (form.draftId && form.draftId !== draft?.draftId) return fail(res, E.DRAFT_NOT_FOUND);
      if (form.draftId !== draft?.draftId || form.draftVersion !== draft?.version) return fail(res, E.VERSION_CONFLICT);
      const policy = resolveGamePolicy(form.gameId, user.region, ctx.gamePolicies);
      if (!policy || policy.gameId !== form.gameId) return fail(res, E.GAME_NOT_FOUND);
      const issue = validateForm(form, policy);
      if (issue) return fail(res, issue.code, issue.field, issue.message);
      // An edit is compared with the approved profile: text it leaves as it was is not checked again.
      const live = form.type === 'EDIT_GAME_PROFILE'
        ? ctx.companionGames.find(g => g.userId === id && g.gameId === form.gameId && g.status === 'APPROVED')
        : undefined;
      if (rejectIfWordlistBlocked(ctx, res, 'style', form.gameDetails.style, live?.style)) return;
      if (rejectIfWordlistBlocked(ctx, res, 'introduction', form.gameDetails.introduction, live?.introduction)) return;
      if (rejectIfWordlistBlocked(ctx, res, 'coverIntro', form.presentation.coverIntro, live?.coverIntro)) return;
      for (const service of form.services ?? []) {
        if (rejectIfWordlistBlocked(ctx, res, 'name', service.name)) return;
        if (rejectIfWordlistBlocked(ctx, res, 'description', service.description)) return;
      }
      if (!validCover || (reused && source()?.coverImageKey !== cover)) return fail(res, E.ATTACHMENT_INVALID, 'coverImage');
      if (!validScreens) return fail(res, E.ATTACHMENT_INVALID, 'screenshot');
      if (p.voiceGreeting && !voice) return fail(res, E.ATTACHMENT_INVALID, 'voiceGreeting');
      if (!p.voiceGreeting && policy.voiceGreetingRequired) return fail(res, E.VALIDATION_FAILED, 'voiceGreeting');
      if (p.voiceGreeting && voice) p.voiceGreeting = { audioKey: p.voiceGreeting.audioKey, durationSec: voice.voice.durationSec };
      p.coverImageKey = cover;
      delete p.reusedCoverFromGameId;
      if (form.gameDetails.style) form.gameDetails.style = cleanPlayStyle(form.gameDetails.style);
      const membership = ctx.playerMembership?.(id);
      // Never attach a form to a different membership while its images are being read.
      if (membership?.membershipId !== initialMembership?.membershipId || membership?.agencyId !== initialMembership?.agencyId) {
        return fail(res, E.VERSION_CONFLICT);
      }
      const previous = rows.find(r => r.userId === id && r.form.gameId === form.gameId && r.form.type === form.type);
      const row: ApplicationRow = {
        id: randomUUID(), userId: id, form, gameName: policy.gameName, region: user.region,
        membershipId: membership?.ownerId === id ? undefined : membership?.membershipId, agencyId: membership?.agencyId, submittedAt: Date.now(),
        status: 'PENDING_REVIEW', version: Math.max(previous?.version ?? 0, draft?.version ?? 0) + 1,
      };
      if (draft) drafts.splice(drafts.indexOf(draft), 1);
      rows.unshift(row);
      ctx.appendAuditLog(id, 'PLAYER_APPLICATION_SUBMITTED', 'companion', row.id, {
        type: form.type, gameId: form.gameId, version: row.version,
        notificationKey: playerApplicationNotificationDedupeKey(row.id, row.version, row.status),
      });
      const game = ctx.companionGames.find(g => g.userId === id && g.gameId === form.gameId && g.status === 'APPROVED');
      if (game) {
        game.pendingApplicationId = row.id;
        game.pendingApplicationVersion = row.version;
        delete game.latestRejectionReason;
      }
      return { status: 201, body: { applicationId: row.id, version: row.version, type: form.type,
        gameId: form.gameId, submittedAt: row.submittedAt, status: row.status } };
    });
    // The draft is gone once submitted; a recording it held and the form no longer uses is deleted.
    void releaseVoices(ctx, id, [draftVoice]);
  });

  app.get(routes.getApplication.path, auth, (req, res) => {
    const row = find(req);
    if (!row) return fail(res, E.APPLICATION_NOT_FOUND);
    if (!canSee(actor(req), row)) return fail(res, E.REVIEW_PERMISSION_LOST);
    res.json(detail(ctx, row, actor(req)));
  });

  app.get(routes.getEvidence.path, auth, async (req, res) => {
    const row = find(req);
    if (!row || !canSee(actor(req), row)) return res.sendStatus(404);
    const key = row.form.gameDetails.screenshotKeys?.find((_, i) => String(i) === req.params.attachmentId);
    const file = key && await readPlayerImage(key, row.userId, 'player_game_screenshot');
    // Membership may have ended or changed while the private object was loading.
    if (!file || !canSee(actor(req), row)) return res.sendStatus(404);
    res.set('X-Content-Type-Options', 'nosniff').type(file.mime).send(file.bytes);
  });

  // A recording under review: the applicant, and whoever may decide this application right now.
  // The platform also reads an approved one while it is public.
  app.get(routes.getApplicationVoice.path, auth, async (req, res) => {
    const row = find(req);
    const allowed = () => !!row && canSee(actor(req), row) && voiceReadable(ctx, row, actor(req));
    const key = row?.form.presentation.voiceGreeting?.audioKey;
    if (!row || !key || !allowed()) return res.sendStatus(404);
    const file = await readVoice(key, row.userId);
    if (!file || !allowed()) return res.sendStatus(404);
    sendVoice(req, res, file.bytes);
  });

  app.get(routes.getCover.path, (req, res, next) => req.headers.authorization ? auth(req, res, next) : next(), async (req, res) => {
    const key = req.params.key;
    const userId = key.split('/')[1];
    const allowed = () => {
      const user = ctx.getUserById(userId);
      if (!user || user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD' || !ownedImage(key, userId, 'player_cover')) return false;
      const player = ctx.companions.find(c => c.userId === userId);
      if (player?.suspended) return false;
      return (player?.status === 'APPROVED' && ctx.companionGames.some(g => g.companionId === player.id &&
        g.status === 'APPROVED' && g.coverImageKey === key)) || (!!actor(req) && rows.some(r => r.userId === userId &&
        pending(r) && r.form.presentation.coverImageKey === key && canSee(actor(req), r)));
    };
    if (!allowed()) return res.sendStatus(404);
    const file = await readPlayerImage(key, userId, 'player_cover');
    if (!file || !allowed()) return res.sendStatus(404);
    res.set('X-Content-Type-Options', 'nosniff').type(file.mime).send(file.bytes);
  });

  const queue = (agency: boolean): express.RequestHandler => (req, res) => {
    const id = actor(req);
    const agencyId = req.params.agencyId;
    if (agency) {
      const member = ctx.playerMembership?.(id);
      if (member?.ownerId !== id || member.agencyId !== agencyId) return fail(res, E.REVIEW_PERMISSION_LOST);
    }
    const { gameId, type, status, cursor } = req.query;
    const limit = Number(req.query.limit ?? 30);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) return fail(res, E.VALIDATION_FAILED, 'limit');
    const filtered = rows.filter(r => !ctx.getUserById(r.userId)?.deletion && (!agency || (r.agencyId === agencyId && ownsApplication(ctx, id, r))) &&
      (!gameId || r.form.gameId === gameId) && (!type || r.form.type === type) && (!status || r.status === status));
    const start = cursor ? filtered.findIndex(r => r.id === cursor) + 1 : 0;
    if (cursor && !start) return fail(res, E.VALIDATION_FAILED, 'cursor');
    const page = filtered.slice(start, start + limit);
    const items = page.map(r => agency ? summary(ctx, r, id) : { ...summary(ctx, r, id), region: r.region, agencyId: r.agencyId ?? null });
    res.json({ items, nextCursor: start + limit < filtered.length ? page.at(-1)!.id : null });
  };
  app.get(routes.adminListApplications.path, auth, ctx.requireAdmin('COMPANION_REVIEW'), queue(false));
  app.get(AGENCY_API_ROUTES.playerApplications.path, auth, queue(true));

  const transition = (withdraw: boolean): express.RequestHandler => (req, res) => {
    const id = actor(req);
    const row = find(req);
    if (!row || (withdraw && id !== row.userId)) return fail(res, E.APPLICATION_NOT_FOUND);
    if (!withdraw && id === row.userId) return fail(res, E.SELF_REVIEW_FORBIDDEN);
    if (ctx.getUserById(row.userId)?.deletion) return fail(res, E.REVIEW_PERMISSION_LOST);
    const source = reviewSource(ctx, id, row);
    // Reauthorize before replaying a cached decision, even if the same owner held a previous term.
    if (!withdraw && !source) return fail(res, E.REVIEW_PERMISSION_LOST);
    const parsed = (withdraw ? PlayerApplicationWithdrawInputSchema : PlayerApplicationDecisionInputSchema).safeParse(req.body);
    if (!parsed.success) {
      const field = String(parsed.error.issues[0].path[0]);
      return fail(res, field === 'reason' && (typeof req.body?.reason !== 'string' || !req.body.reason.trim()) ? E.REASON_REQUIRED : E.VALIDATION_FAILED, field);
    }
    const input = parsed.data;
    // Recordings this decision may leave without an owner: the one it replaces, or the one it refuses.
    const voices = [row.form.presentation.voiceGreeting?.audioKey,
      ...ctx.companionGames.filter(g => g.userId === row.userId).map(g => g.voiceGreeting?.audioKey)];
    write(req, res, withdraw ? 'player.withdraw' : 'player.decision', { applicationId: row.id, ...input }, () => {
      const conflict = transitionConflict(row, input.expectedVersion);
      if (conflict) return fail(res, conflict);
      const { form, userId } = row;
      const { type, gameId } = form;
      const now = Date.now();
      const game = ctx.companionGames.find(g => g.pendingApplicationId === row.id);
      const decision = withdraw ? undefined : input as PlayerApplicationDecisionInput;
      let result = {};
      if (decision?.action === 'APPROVE') {
        const user = ctx.getUserById(userId);
        if (!user || user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD') return fail(res, E.SUSPENDED);
        const invalid = qualificationConflict(ctx, userId, form);
        if (invalid) return fail(res, invalid);
        const policy = resolveGamePolicy(gameId, row.region, ctx.gamePolicies);
        if (!policy || user.region !== row.region || validateForm(form, policy)) return fail(res, E.POLICY_VERSION_STALE);
        result = publish(ctx, row, now);
      }
      if (game) {
        delete game.pendingApplicationId;
        delete game.pendingApplicationVersion;
        if (decision?.action === 'REJECT') game.latestRejectionReason = decision.reason;
      }
      row.version++;
      const base = { applicationId: row.id, version: row.version };
      if (!decision || decision.action === 'REJECT') {
        const existing = slot(userId, form);
        if (existing) {
          row.draftId = existing.draftId;
        } else {
          const draftId = form.draftId && !drafts.some(d => d.userId === userId && d.draftId === form.draftId)
            ? form.draftId : randomUUID();
          row.draftId = draftId;
          drafts.push({ id: randomUUID(), draftId, userId, version: row.version, savedAt: now,
            form: structuredClone({ type, gameId, step: 4 as const, gameDetails: form.gameDetails,
              presentation: form.presentation, services: form.services }) });
        }
      }
      if (!decision) {
        row.status = 'WITHDRAWN';
        ctx.appendAuditLog(id, 'PLAYER_APPLICATION_WITHDRAWN', 'companion', row.id, { type, gameId, version: row.version });
        return { status: 200, body: { ...base, status: row.status, draftId: row.draftId } };
      }
      row.status = decision.action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      row.reviewerId = id;
      row.decision = { action: decision.action, source: source!, decidedAt: now,
        ...(decision.action === 'REJECT' ? { reason: decision.reason } : {}) };
      ctx.appendAuditLog(id, 'PLAYER_APPLICATION_' + row.status, 'companion', row.id,
        {
          ...row.decision, version: row.version, expectedVersion: input.expectedVersion, type, gameId,
          notificationKey: playerApplicationNotificationDedupeKey(row.id, row.version, row.status),
        });
      return { status: 200, body: { ...base, status: row.status, type, gameId, source,
        reason: row.decision.reason ?? null, decidedAt: now, ...result } };
    }, row.userId);
    void releaseVoices(ctx, row.userId, voices);
  };
  app.post(routes.withdrawApplication.path, auth, transition(true));

  // Platform takedown of one approved recording. Only the recording goes: the game, its services,
  // orders and any application still under review stay as they are. The companion may record again
  // and send it for review. Repeating the call changes nothing and sends nothing.
  app.post(routes.adminRemoveVoice.path, auth, ctx.requireAdmin('COMPANION_REVIEW'), (req, res) => {
    const id = actor(req);
    const row = find(req);
    if (!row || ctx.getUserById(row.userId)?.deletion) return fail(res, E.APPLICATION_NOT_FOUND);
    if (reviewSource(ctx, id, row) !== 'PLATFORM') return fail(res, E.REVIEW_PERMISSION_LOST);
    const key = row.form.presentation.voiceGreeting?.audioKey;
    if (row.status !== 'APPROVED' || !key) return fail(res, E.APPLICATION_NOT_FOUND);
    const parsed = PlayerVoiceRemovalInputSchema.safeParse(req.body);
    if (!parsed.success) {
      const field = String(parsed.error.issues[0].path[0] ?? 'reason');
      return fail(res, field === 'reason' && (typeof req.body?.reason !== 'string' || !req.body.reason.trim()) ? E.REASON_REQUIRED : E.VALIDATION_FAILED, field);
    }
    const { reason } = parsed.data;
    const { userId, gameName } = row;
    const gameId = row.form.gameId;
    let removed = false;
    write(req, res, 'player.voiceRemoval', { applicationId: row.id, reason }, () => {
      const game = liveVoiceGame(ctx, userId, gameId, key);
      if (game) {
        const { durationSec } = game.voiceGreeting!;
        delete game.voiceGreeting;
        removed = true;
        ctx.appendAuditLog(id, 'PLAYER_VOICE_REMOVED', 'companion', row.id, { userId, gameId, audioKey: key, durationSec, reason });
      }
      return { status: 200, body: { applicationId: row.id, gameId, removed } };
    }, userId);
    if (!removed) return;
    notifyVoiceRemoved(ctx, userId, key, gameName + ' · ' + reason);
    void releaseVoices(ctx, userId, [key]);
  });
  app.post(routes.decideApplication.path, auth, transition(false));
}
