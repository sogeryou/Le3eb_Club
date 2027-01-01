import { ownedImage, playerImageKey, writePlayerImage } from '../storage/playerImages.js';
import { ownedVoice, sweepVoices, voiceKey, voiceStorageAvailable, writeLocalVoice } from '../storage/playerVoice.js';
import { voiceReferences } from '../domain/voiceGreeting.js';
import { inspectVoice, VOICE_MAX_BYTES, VOICE_MIME, VOICE_UPLOAD_PURPOSE } from '../../shared/voiceGreeting.js';
import { AgencyUploadPurposeSchema } from '../../shared/agency.js';
import { PlayerUploadPurposeSchema } from '../../shared/playerApplications.js';
import express from 'express';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { existingLocalFile, localFolder } from '../storage/localFiles.js';
import type { AppContext } from '../app/context.js';
import { DevObjectStore, S3ObjectStore, resolveObjectStore, validateUploadMime, applicationAvatarUrl } from '../storage/objectStore.js';
import { loadEnv } from '../config/env.js';
import { AVATAR_MAX_BYTES, avatarKey, imageMime, isAvatarMime, isOwnedAvatarKey, matchesAvatarMime } from '../storage/avatarUpload.js';
import { isOwnedReportAttachmentKey, isReportStorageAvailable, reportAttachmentKey, writeLocalReportAttachment } from '../storage/reportAttachment.js';
import { isOwnedTicketAttachmentKey, isTicketStorageAvailable, ticketAttachmentKey, writeLocalTicketAttachment } from '../storage/ticketAttachment.js';

const avatarDirectory = localFolder('avatars');
const localAvatarUrl = applicationAvatarUrl;
const localEnabled = () => (loadEnv().NODE_ENV !== 'production' || loadEnv().STAGING_MODE === 'true') && resolveObjectStore() instanceof DevObjectStore;

export async function storeRegistrationAvatar(owner: string, bytes: Buffer) {
  const mime = imageMime(bytes);
  if (!mime || bytes.length > AVATAR_MAX_BYTES) throw new Error('Invalid avatar');
  const key = avatarKey(owner, mime);
  const store = resolveObjectStore();
  if (store instanceof S3ObjectStore) return store.storeRegistrationAvatar(key, bytes, mime);
  if (!localEnabled()) throw new Error('Avatar storage is not configured');
  const target = path.join(avatarDirectory, key);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes, { flag: 'wx' });
  return localAvatarUrl(key);
}

export function registerUploadRoutes(app: express.Application, ctx: AppContext) {
  app.post('/api/uploads/signed', ctx.authMiddleware, async (req, res) => {
    if (req.body?.purpose === VOICE_UPLOAD_PURPOSE) {
      const userId = (req as express.Request & { authUserId: string }).authUserId;
      if (req.body?.mime !== VOICE_MIME) return ctx.sendError(res, 400, 'UPLOAD_MIME_INVALID', 'Use a 16-bit mono PCM WAV recording');
      try {
        if (!voiceStorageAvailable()) throw new Error('Private storage required');
        const store = resolveObjectStore();
        const key = voiceKey(userId);
        const signed = store instanceof S3ObjectStore
          ? await store.presignPut(key, VOICE_MIME, VOICE_MAX_BYTES, true)
          : await store.presignPut(key, VOICE_MIME, VOICE_MAX_BYTES);
        // Recordings picked earlier and never submitted are cleared here, a day after they were stored.
        void sweepVoices(userId, voiceReferences(ctx, userId));
        return res.json({ ...signed, fields: {} });
      } catch {
        return ctx.sendError(res, 503, 'PLAYER_STORAGE_UNAVAILABLE', 'Private storage is unavailable');
      }
    }
    const purpose = PlayerUploadPurposeSchema.or(AgencyUploadPurposeSchema).safeParse(req.body?.purpose);
    if (purpose.success) {
      const mime = req.body.mime;
      if (!isAvatarMime(mime)) return ctx.sendError(res, 400, 'UPLOAD_MIME_INVALID', 'Use JPEG, PNG or WebP');
      try {
        if (!isReportStorageAvailable()) throw new Error('Private storage required');
        const store = resolveObjectStore();
        const key = playerImageKey((req as express.Request & { authUserId: string }).authUserId, purpose.data, mime);
        const signed = store instanceof S3ObjectStore
          ? await store.presignPut(key, mime, AVATAR_MAX_BYTES, true)
          : await store.presignPut(key, mime, AVATAR_MAX_BYTES);
        return res.json({ ...signed, fields: {} });
      } catch {
        return ctx.sendError(res, 503, 'PLAYER_STORAGE_UNAVAILABLE', 'Private image storage is unavailable');
      }
    }
    if (req.body?.purpose === 'avatar') {
      const userId = (req as any).authUserId as string;
      const mime = req.body?.mime;
      if (!isAvatarMime(mime)) return ctx.sendError(res, 400, 'UPLOAD_MIME_INVALID', 'Use JPEG, PNG or WebP');
      try {
        const store = resolveObjectStore();
        if (!localEnabled() && (!(store instanceof S3ObjectStore) || (!loadEnv().S3_PUBLIC_BASE_URL && loadEnv().S3_BUCKET_VISIBILITY !== 'private'))) {
          return ctx.sendError(res, 503, 'AVATAR_STORAGE_UNAVAILABLE', 'Avatar storage is not configured');
        }
        const key = avatarKey(userId, mime);
        const signed = store instanceof S3ObjectStore
          ? await store.presignPut(key, mime, AVATAR_MAX_BYTES, true)
          : await store.presignPut(key, mime, AVATAR_MAX_BYTES);
        return res.json({ ...signed, fields: {} });
      } catch {
        return ctx.sendError(res, 503, 'AVATAR_STORAGE_UNAVAILABLE', 'Avatar storage is unavailable');
      }
    }
    if (req.body?.purpose === 'report_attachment') {
      res.set('Cache-Control', 'private, no-store');
      const userId = (req as express.Request & { authUserId: string }).authUserId;
      const mime = req.body?.mime;
      if (!isAvatarMime(mime)) return ctx.sendError(res, 400, 'UPLOAD_MIME_INVALID', 'Use JPEG, PNG or WebP');
      try {
        const store = resolveObjectStore();
        if (!isReportStorageAvailable()) {
          return ctx.sendError(res, 503, 'REPORT_STORAGE_UNAVAILABLE', 'Report attachment storage is not configured');
        }
        const key = reportAttachmentKey(userId, mime);
        const signed = store instanceof S3ObjectStore
          ? await store.presignPut(key, mime, AVATAR_MAX_BYTES, true)
          : await store.presignPut(key, mime, AVATAR_MAX_BYTES);
        return res.json({ ...signed, fields: {} });
      } catch {
        return ctx.sendError(res, 503, 'REPORT_STORAGE_UNAVAILABLE', 'Report attachment storage is unavailable');
      }
    }
    if (req.body?.purpose === 'ticket_attachment') {
      const userId = (req as express.Request & { authUserId: string }).authUserId;
      const mime = req.body?.mime;
      if (!isAvatarMime(mime)) return ctx.sendError(res, 400, 'UPLOAD_MIME_INVALID', 'Use JPEG, PNG or WebP');
      try {
        const store = resolveObjectStore();
        if (!isTicketStorageAvailable()) {
          return ctx.sendError(res, 503, 'TICKET_STORAGE_UNAVAILABLE', 'Ticket attachment storage is not configured');
        }
        const key = ticketAttachmentKey(userId, mime);
        const signed = store instanceof S3ObjectStore
          ? await store.presignPut(key, mime, AVATAR_MAX_BYTES, true)
          : await store.presignPut(key, mime, AVATAR_MAX_BYTES);
        return res.json({ ...signed, fields: {} });
      } catch {
        return ctx.sendError(res, 503, 'TICKET_STORAGE_UNAVAILABLE', 'Ticket attachment storage is unavailable');
      }
    }
    const kind = req.body?.kind === 'video' ? 'video' : 'image';
    const mime = String(req.body?.mime || (kind === 'video' ? 'video/mp4' : 'image/jpeg'));
    const check = validateUploadMime(mime, kind);
    if (!check.ok) return ctx.sendError(res, 400, 'UPLOAD_MIME_INVALID', 'MIME not allowed');
    const key = `uploads/${(req as any).authUserId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const store = resolveObjectStore();
    const signed = await store.presignPut(key, mime, check.maxBytes);
    res.json({ ...signed, fields: {}, maxBytes: check.maxBytes });
  });

  app.put('/api/uploads/dev-put', ctx.authMiddleware, express.raw({ type: ['image/jpeg', 'image/png', 'image/webp', VOICE_MIME], limit: AVATAR_MAX_BYTES }), async (req, res) => {
    if (!localEnabled()) return res.sendStatus(404);
    const userId = (req as any).authUserId as string;
    const key = String(req.query.key ?? '');
    if (ownedVoice(key, userId)) {
      // The same check the submit makes on the stored file: real WAV, real size, real duration.
      if (!Buffer.isBuffer(req.body) || req.get('Content-Type') !== VOICE_MIME || !inspectVoice(req.body).ok) return res.sendStatus(415);
      try {
        await writeLocalVoice(key, req.body);
        return res.sendStatus(204);
      } catch {
        return res.sendStatus(409);
      }
    }
    const isAvatar = isOwnedAvatarKey(key, userId);
    const isReport = isOwnedReportAttachmentKey(key, userId);
    const isTicket = isOwnedTicketAttachmentKey(key, userId);
    const playerImage = ownedImage(key, userId, 'agency_cover') ||
      ownedImage(key, userId, 'player_cover') || ownedImage(key, userId, 'player_game_screenshot');
    if (!playerImage && !isAvatar && !isReport && !isTicket) return res.sendStatus(403);
    if (!Buffer.isBuffer(req.body) || !matchesAvatarMime(key, imageMime(req.body)) || imageMime(req.body) !== req.get('Content-Type')) {
      return res.sendStatus(415);
    }
    try {
      if (playerImage) {
        await writePlayerImage(key, req.body);
      } else if (isReport) {
        await writeLocalReportAttachment(key, req.body);
      } else if (isTicket) {
        await writeLocalTicketAttachment(key, req.body);
      } else {
        const target = path.join(avatarDirectory, key);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, req.body, { flag: 'wx' });
      }
      return res.sendStatus(204);
    } catch {
      return res.sendStatus(409);
    }
  });

  app.get('/api/uploads/avatar/uploads/:owner/avatars/:file', async (req, res) => {
    const { owner, file } = req.params;
    if (ctx.getUserById(owner)?.deletion) return res.sendStatus(404);
    const key = `uploads/${owner}/avatars/${file}`;
    if (!isOwnedAvatarKey(key, owner) || ctx.getUserById(owner)?.avatarUrl !== localAvatarUrl(key)) return res.sendStatus(404);
    try {
      const store = resolveObjectStore();
      if (store instanceof S3ObjectStore) {
        if (loadEnv().S3_BUCKET_VISIBILITY !== 'private' || loadEnv().S3_PUBLIC_BASE_URL) return res.sendStatus(404);
        const avatar = await store.readAvatar(key);
        if (!avatar) return res.sendStatus(404);
        return res.set('X-Content-Type-Options', 'nosniff').type(avatar.mime).send(avatar.bytes);
      }
      if (!localEnabled()) return res.sendStatus(404);
      const bytes = await readFile(existingLocalFile('avatars', key));
      const mime = imageMime(bytes);
      if (!matchesAvatarMime(key, mime)) return res.sendStatus(404);
      return res.set('X-Content-Type-Options', 'nosniff').type(mime).send(bytes);
    } catch {
      return res.sendStatus(404);
    }
  });

  app.post('/api/uploads/commit', ctx.authMiddleware, async (req, res) => {
    if (req.body?.purpose === 'avatar') {
      const userId = (req as any).authUserId as string;
      const key = String(req.body?.key ?? '');
      const user = ctx.getUserById(userId);
      if (!user || !isOwnedAvatarKey(key, userId)) return ctx.sendError(res, 403, 'UPLOAD_FORBIDDEN', 'Upload does not belong to this account');
      let avatarUrl: string | null = null;
      try {
        const store = resolveObjectStore();
        if (store instanceof S3ObjectStore) avatarUrl = await store.verifiedAvatarUrl(key);
        else if (localEnabled()) {
          const bytes = await readFile(existingLocalFile('avatars', key));
          if (bytes.length <= AVATAR_MAX_BYTES && matchesAvatarMime(key, imageMime(bytes))) avatarUrl = localAvatarUrl(key);
        }
      } catch { /* unverified upload must not change the profile */ }
      if (!avatarUrl) return ctx.sendError(res, 422, 'AVATAR_UPLOAD_UNVERIFIED', 'Upload a valid image before saving');
      if (user.deletion) return ctx.sendError(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE', 'Account unavailable');
      const previousAvatarUrl = user.avatarUrl;
      user.avatarUrl = avatarUrl;
      try {
        ctx.persistState();
      } catch {
        user.avatarUrl = previousAvatarUrl;
        return ctx.sendError(res, 503, 'AVATAR_PROFILE_SAVE_FAILED', 'Avatar could not be saved');
      }
      return res.status(201).json({ avatarUrl });
    }
    res.status(201).json({
      id: `asset_${Math.random().toString(36).slice(2, 9)}`,
      key: req.body?.key,
      status: 'PENDING',
      ownerId: (req as any).authUserId,
    });
  });
}
