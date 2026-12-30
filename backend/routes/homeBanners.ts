import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { existingLocalFile, localFolder } from '../storage/localFiles.js';
import type express from 'express';
import formidable, { multipart } from 'formidable';
import { z } from 'zod';
import { bannerCategories, bannerMaxBytes, type AdminBanner, type BannerSettings, type BannerTarget } from '../../shared/homeBanners.js';
import { GAME_CATALOG, resolveStoredGame } from '../../shared/games.js';
import type { AppContext } from '../app/context.js';
import type { StoredBanner } from '../domain/types.js';
import { imageMime } from '../storage/avatarUpload.js';
import { adminRegionMatches, authUserOf, viewerRegion } from '../domain/regionScope.js';

const folder = localFolder('home-banners');
const publicPath = '/api/home/banners';
const adminPath = '/api/admin/home-banners';
const targetSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({ type: z.literal('game'), id: z.string().trim().min(1).max(100) }),
  z.object({ type: z.literal('companion'), id: z.string().trim().min(1).max(100) }),
  z.object({ type: z.literal('category'), id: z.enum(bannerCategories) }),
]);
const date = z.number().int().min(0).max(8_640_000_000_000_000).nullable();
const settingsSchema = z.object({
  title: z.string().trim().min(1).max(120),
  order: z.number().int().min(0).max(10_000),
  target: targetSchema,
  startsAt: date,
  endsAt: date,
  region: z.enum(['ar', 'tr', 'en']),
  expectedRevision: z.number().int().positive().optional(),
}).refine(row => row.startsAt === null || row.endsAt === null || row.startsAt < row.endsAt, {
  message: 'End time must be later than start time',
});

function readMetadata(value: string | undefined) {
  try { return settingsSchema.safeParse(JSON.parse(value ?? '')); }
  catch { return null; }
}

function visible(row: StoredBanner, now: number) {
  return row.published && (row.startsAt === null || row.startsAt <= now) && (row.endsAt === null || row.endsAt > now);
}

function adminFields({ id, title, order, target, startsAt, endsAt, published, revision, region }: StoredBanner): AdminBanner {
  return { id, title, order, target, startsAt, endsAt, published, revision, region: region ?? null };
}

function sortBanners(a: StoredBanner, b: StoredBanner) {
  return a.order - b.order || a.id.localeCompare(b.id);
}

function removeFile(path: string) {
  try { rmSync(path, { force: true, recursive: true }); }
  catch { /* Do not roll back saved metadata because a retired file could not be removed. */ }
}

export function registerHomeBannerRoutes(app: express.Application, ctx: AppContext, banners: StoredBanner[]) {
  const { authMiddleware, requireAdmin, sendError, persistState, appendAuditLog } = ctx;
  const access = [authMiddleware, requireAdmin('BANNER_MANAGE')];
  const optionalAuth: express.RequestHandler = (req, res, next) =>
    req.headers.authorization?.startsWith('Bearer ') ? authMiddleware(req, res, next) : next();
  const find = (id: string) => banners.find(row => row.id === id);

  function targetAvailable(target: BannerTarget) {
    if (target.type === 'game') return GAME_CATALOG.some(game => game.id === target.id);
    if (target.type !== 'companion') return true;
    const companion = ctx.companions.find(row => row.id === target.id);
    return !!companion && companion.status === 'APPROVED' && !!ctx.getUserById(companion.userId) && !!resolveStoredGame(companion.gameName);
  }

  function commit(row: StoredBanner, actor: string, action: string) {
    const index = banners.findIndex(item => item.id === row.id);
    const previous = banners[index];
    const auditCount = ctx.auditLogs.length;
    if (previous) banners[index] = row;
    else banners.push(row);
    try {
      appendAuditLog(actor, action, 'banner', row.id, { published: row.published, revision: row.revision });
      persistState();
    } catch (error) {
      if (previous) banners[index] = previous;
      else banners.pop();
      ctx.auditLogs.splice(0, ctx.auditLogs.length - auditCount);
      throw error;
    }
    return adminFields(row);
  }

  function sendImage(row: StoredBanner | undefined, res: express.Response, next: express.NextFunction) {
    if (!row || !/^[a-f\d-]{36}$/.test(row.imageKey)) return sendError(res, 404, 'BANNER_IMAGE_NOT_FOUND', 'Banner image not found');
    res.set({ 'Content-Type': row.mime, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.sendFile(existingLocalFile('home-banners', row.imageKey), error => {
      if (!error) return;
      if (res.headersSent) return next(error);
      res.removeHeader('Content-Type');
      sendError(res, 404, 'BANNER_IMAGE_NOT_FOUND', 'Banner image not found');
    });
  }

  // Legacy/unassigned banners remain hidden until operations explicitly assigns a region.
  const inRegion = (row: StoredBanner, req: express.Request) => {
    const target = row.target;
    return !!row.region && row.region === viewerRegion(authUserOf(req), req) &&
      (target.type !== 'companion' || ctx.companions.find(c => c.id === target.id)?.region === row.region);
  };
  app.get(publicPath, optionalAuth, (req, res) => {
    const now = Date.now();
    res.set('Cache-Control', 'no-store').json(banners.filter(row => visible(row, now) && targetAvailable(row.target) && inRegion(row, req)).sort(sortBanners)
      .map(({ id, title, revision, target, endsAt }) => ({ id, title, endsAt, imageUrl: `${publicPath}/${id}/image?v=${revision}`, target })));
  });

  app.get(publicPath + '/:id/image', optionalAuth, (req, res, next) => {
    const row = find(req.params.id);
    sendImage(row && visible(row, Date.now()) && targetAvailable(row.target) && inRegion(row, req) ? row : undefined, res, next);
  });

  app.get(adminPath, ...access, (req, res) => {
    res.set('Cache-Control', 'private, no-store').json(banners.filter(row => adminRegionMatches(req, row.region)).sort(sortBanners).map(adminFields));
  });

  app.get(adminPath + '/:id/image', ...access, (req, res, next) => sendImage(find(req.params.id), res, next));

  const save: express.RequestHandler = async (req, res, next) => {
    if (!req.is('multipart/form-data')) {
      sendError(res, 400, 'BANNER_SETTINGS_INVALID', 'Submit banner settings and a JPEG, PNG or WebP image');
      return;
    }
    let temporary: string | undefined;
    let newImage: string | undefined;
    try {
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      temporary = mkdtempSync(join(folder, '.upload-'));
      let fields: Record<string, string[]>;
      let files: Record<string, { filepath: string; mimetype: string | null }[]>;
      try {
        [fields, files] = await formidable({
          uploadDir: temporary, enabledPlugins: [multipart], maxFiles: 1, maxFields: 1, maxFieldsSize: 8192,
          maxFileSize: bannerMaxBytes, maxTotalFileSize: bannerMaxBytes,
        }).parse(req);
      } catch (error) {
        if (!res.destroyed) sendError(res, (error as { httpCode?: number }).httpCode === 413 ? 413 : 400,
          'BANNER_IMAGE_INVALID', 'Choose one JPEG, PNG or WebP image up to 5 MB');
        return;
      }
      if (res.destroyed) return;
      const result = readMetadata(fields.metadata?.[0]);
      if (!result?.success) {
        sendError(res, 400, 'BANNER_SETTINGS_INVALID', result && !result.success
          ? result.error.issues[0].message : 'Enter valid banner settings');
        return;
      }
      const { expectedRevision, ...settings } = result.data as BannerSettings & { expectedRevision?: number };
      if (!targetAvailable(settings.target)) {
        sendError(res, 400, 'BANNER_SETTINGS_INVALID', 'Choose an available banner destination');
        return;
      }
      const previous = req.params.id ? find(req.params.id) : undefined;
      if (req.params.id && !previous) {
        sendError(res, 404, 'BANNER_NOT_FOUND', 'Banner not found');
        return;
      }
      if (previous && previous.revision !== expectedRevision) {
        sendError(res, 409, 'BANNER_CHANGED', 'This banner changed. Reload it before saving');
        return;
      }
      const image = files.image?.[0];
      if (Object.keys(files).some(key => key !== 'image') || (!previous && !image)) {
        sendError(res, 400, 'BANNER_IMAGE_INVALID', 'Choose one JPEG, PNG or WebP image up to 5 MB');
        return;
      }
      let imageKey = previous?.imageKey;
      let mime = previous?.mime;
      if (image) {
        const bytes = readFileSync(image.filepath);
        const detectedMime = imageMime(bytes);
        if (!detectedMime || detectedMime !== image.mimetype) {
          sendError(res, 400, 'BANNER_IMAGE_INVALID', 'Choose one JPEG, PNG or WebP image up to 5 MB');
          return;
        }
        mime = detectedMime;
        imageKey = randomUUID();
        newImage = join(folder, imageKey);
        writeFileSync(newImage, bytes, { flag: 'wx', mode: 0o600 });
      }
      if (!mime || !imageKey) throw new Error('Banner image metadata is missing');
      const { region, ...rest } = settings;
      const row: StoredBanner = {
        ...rest, ...((region === undefined ? previous?.region : region) ? { region: (region === undefined ? previous?.region : region)! } : {}), id: previous?.id ?? randomUUID(), imageKey, mime, published: previous?.published ?? false,
        revision: (previous?.revision ?? 0) + 1,
      };
      const saved = commit(row, (req as express.Request & { authUserId: string }).authUserId, previous ? 'BANNER_EDIT' : 'BANNER_CREATE');
      newImage = undefined;
      if (previous && previous.imageKey !== imageKey) removeFile(existingLocalFile('home-banners', previous.imageKey));
      res.status(previous ? 200 : 201).json(saved);
    } catch (error) {
      if (newImage) removeFile(newImage);
      next(error);
    } finally {
      if (temporary) removeFile(temporary);
    }
  };

  app.post(adminPath, ...access, save);
  app.patch(adminPath + '/:id', ...access, save);
  app.post(adminPath + '/:id/publication', ...access, (req, res) => {
    const row = find(req.params.id);
    if (!row) return sendError(res, 404, 'BANNER_NOT_FOUND', 'Banner not found');
    const published = req.body?.published;
    if (typeof published !== 'boolean') return sendError(res, 400, 'BANNER_SETTINGS_INVALID', 'Select a publication status');
    if (published && !targetAvailable(row.target)) return sendError(res, 400, 'BANNER_SETTINGS_INVALID', 'Choose an available destination before publishing');
    if (published === row.published) return res.json(adminFields(row));
    res.json(commit({ ...row, published, revision: row.revision + 1 },
      (req as express.Request & { authUserId: string }).authUserId, published ? 'BANNER_PUBLISH' : 'BANNER_UNPUBLISH'));
  });
}
