import type express from 'express';
import { z } from 'zod';
import { RegionSchema, type RegionChangeRequest } from '../../shared/regions.js';
import type { AppContext } from '../app/context.js';
import { regionAssets, reviewRegionChange, submitRegionChange } from '../domain/regionTransfer.js';
import { regionPolicy } from '../domain/regions.js';
import { cursorPaginate } from './listQuery.js';

const SubmitBody = z.object({
  target: RegionSchema,
  reason: z.string().trim().min(1).max(500),
  waiveDiamonds: z.boolean(),
  acknowledgedAssetLoss: z.literal(true),
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
const DecisionBody = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().trim().min(1).max(500),
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
const PlacementBody = z.object({ region: RegionSchema, reason: z.string().trim().min(1).max(500) }).strict();
const DismissBody = z.object({ reason: z.string().trim().min(1).max(500) }).strict();

const statusFor: Record<string, number> = {
  REGION_USER_NOT_FOUND: 404, REGION_REQUEST_NOT_FOUND: 404, REGION_TARGET_INVALID: 422, REGION_CONSENT_REQUIRED: 422,
  REGION_REASON_REQUIRED: 422, REGION_ASSETS_CHANGED: 409, REGION_REQUEST_PENDING: 409, REGION_REQUEST_CLOSED: 409,
  REGION_REQUEST_EXPIRED: 409, REGION_REQUEST_STALE: 409, REGION_ASSETS_PENDING: 409, REGION_DIAMONDS_REQUIRE_WAIVER: 409,
  REGION_BALANCE_INVALID: 409, REGION_DELETION_PENDING: 409, REGION_REVIEW_FORBIDDEN: 403, REGION_STORAGE_UNAVAILABLE: 503,
};

/**
 * Region change requests (user side) and the operations review desk (admin side).
 * Users cannot change their own region; they ask, and a REGION_REVIEW operator decides.
 */
export function registerRegionRoutes(app: express.Application, ctx: AppContext) {
  app.use('/api/admin', (req, res, next) => {
    if (req.query.region !== undefined && !['ar', 'tr', 'en', 'unplaced'].includes(String(req.query.region))) return ctx.sendError(res, 422, 'REGION_FILTER_INVALID', 'Invalid region filter');
    next();
  });
  const { authMiddleware, requireAdmin, sendError, getUserById, persistState, appendAuditLog } = ctx;
  const actor = (req: express.Request) => (req as express.Request & { authUserId: string }).authUserId;
  const fail = (res: express.Response, error: unknown) => {
    const code = error instanceof Error ? error.message : '';
    if (!(code in statusFor)) throw error;
    return sendError(res, statusFor[code], code, code);
  };
  const expire = (now = Date.now()) => {
    const expired = ctx.regionRequests.flatMap((r, i) => r.status === 'PENDING' && r.expiresAt <= now ? [{ r, i }] : []);
    if (!expired.length) return;
    for (const { r, i } of expired) ctx.regionRequests[i] = { ...r, status: 'EXPIRED' };
    try { persistState(); } catch (error) { for (const { r, i } of expired) ctx.regionRequests[i] = r; throw error; }
  };
  const describe = (r: RegionChangeRequest) => {
    const user = getUserById(r.userId);
    return { ...r, user: user ? { id: user.id, username: user.username, email: user.email, region: user.region ?? null,
      nationality: user.nationality ?? null, isCompanion: ctx.companions.some(c => c.userId === user.id) } : null,
    liveAssets: r.status === 'PENDING' ? regionAssets(ctx, r.userId) : undefined };
  };
  const byRegion = (req: express.Request) => {
    const parsed = RegionSchema.safeParse(req.query.region);
    return parsed.success ? parsed.data : undefined;
  };
  app.use(['/api/regions', '/api/admin/regions'], (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });

  app.get('/api/regions/me', authMiddleware, (req, res) => {
    const user = getUserById(actor(req));
    if (!user) return sendError(res, 404, 'REGION_USER_NOT_FOUND', 'User not found');
    expire();
    const requests = ctx.regionRequests.filter(r => r.userId === user.id).sort((a, b) => b.createdAt - a.createdAt);
    res.json({ region: user.region ?? null, reviewPending: !user.region, assets: regionAssets(ctx, user.id),
      pendingRequest: requests.find(r => r.status === 'PENDING') ?? null, history: requests.slice(0, 10) });
  });

  app.post('/api/regions/change-requests', authMiddleware, (req, res) => {
    const body = SubmitBody.safeParse(req.body);
    if (!body.success) return sendError(res, 422, 'REGION_REQUEST_INVALID', 'Choose a target region, give a reason and confirm the asset notice');
    expire();
    try { res.status(201).json(submitRegionChange(ctx, actor(req), body.data as Parameters<typeof submitRegionChange>[2])); }
    catch (error) { fail(res, error); }
  });

  const review = [authMiddleware, requireAdmin('REGION_REVIEW')];

  app.get('/api/admin/regions/change-requests', ...review, (req, res) => {
    expire();
    const status = String(req.query.status || '');
    const region = byRegion(req);
    const rows = ctx.regionRequests.filter(r => (!status || r.status === status) &&
      (req.query.region === 'unplaced' ? r.from === null : !region || r.from === region || r.target === region))
      .sort((a, b) => b.createdAt - a.createdAt).map(describe);
    res.json(cursorPaginate(rows, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.post('/api/admin/regions/change-requests/:id/decision', ...review, (req, res) => {
    const body = DecisionBody.safeParse(req.body);
    if (!body.success) return sendError(res, 422, 'REGION_REASON_REQUIRED', 'Choose approve or reject and give a reason');
    try {
      const result = reviewRegionChange(ctx, req.params.id, actor(req), body.data.decision, body.data.reason, body.data.expectedRevision);
      res.json(describe(result));
    } catch (error) { fail(res, error); }
  });

  /** Accounts the server could not place, plus placed accounts whose signals kept pointing elsewhere. */
  app.get('/api/admin/regions/review-queue', ...review, (req, res) => {
    const region = byRegion(req);
    const rows = ctx.users.filter(u => u.role !== 'ADMIN' && !u.deletion && (!u.region || u.regionReviewRequired) && (req.query.region === 'unplaced' ? !u.region : !region || u.region === region ||
      u.regionDecision?.region === region || u.regionStreak?.candidate === region))
      .sort((a, b) => (b.regionDecision?.decidedAt ?? b.createdAt) - (a.regionDecision?.decidedAt ?? a.createdAt))
      .map(u => ({ id: u.id, username: u.username, email: u.email, region: u.region ?? null, nationality: u.nationality ?? null,
        country: u.country ?? null, kind: u.region ? 'MISMATCH' : 'UNPLACED', decision: u.regionDecision ?? null, streak: u.regionStreak ?? null }));
    res.json(cursorPaginate(rows, req.query.page, req.query.pageSize, req.query.cursor));
  });

  /** Place an account that has no region yet. Placed accounts only move through a change request. */
  app.post('/api/admin/regions/users/:id/placement', ...review, (req, res) => {
    const body = PlacementBody.safeParse(req.body);
    if (!body.success) return sendError(res, 422, 'REGION_REASON_REQUIRED', 'Choose a region and give a reason');
    const user = getUserById(req.params.id);
    if (!user || user.role === 'ADMIN') return sendError(res, 404, 'REGION_USER_NOT_FOUND', 'User not found');
    if (user.deletion || user.deletionReview) return sendError(res, 409, 'REGION_DELETION_PENDING', 'Account deletion is pending or completed');
    if (user.region) return sendError(res, 409, 'REGION_ALREADY_PLACED', 'Placed accounts change region only through a change request');
    const before = { ...user };
    const companions = ctx.companions.flatMap((row, i) => row.userId === user.id && !row.region ? [{ row, i }] : []);
    Object.assign(user, { region: body.data.region, regionReviewRequired: false, regionRevision: (user.regionRevision ?? 0) + 1 });
    for (const { row, i } of companions) ctx.companions[i] = { ...row, region: body.data.region };
    const audits = ctx.auditLogs.length;
    try {
      appendAuditLog(actor(req), 'REGION_PLACE', 'user', user.id, { region: body.data.region, reason: body.data.reason, decision: before.regionDecision ?? null });
      persistState();
    } catch (error) {
      for (const key of Object.keys(user) as (keyof typeof user)[]) if (!(key in before)) delete user[key];
      Object.assign(user, before);
      for (const { row, i } of companions) ctx.companions[i] = row;
      ctx.auditLogs.splice(0, ctx.auditLogs.length - audits);
      throw error;
    }
    res.json({ id: user.id, region: user.region });
  });

  /** Close a mismatch flag without moving the user (the flag never moves anyone by itself). */
  app.post('/api/admin/regions/users/:id/dismiss', ...review, (req, res) => {
    const body = DismissBody.safeParse(req.body);
    if (!body.success) return sendError(res, 422, 'REGION_REASON_REQUIRED', 'Give a reason');
    const user = getUserById(req.params.id);
    if (!user?.region) return sendError(res, 404, 'REGION_USER_NOT_FOUND', 'User not found');
    if (user.deletion) return sendError(res, 409, 'REGION_DELETION_PENDING', 'Account deletion is pending or completed');
    const before = { flag: user.regionReviewRequired, streak: user.regionStreak };
    user.regionReviewRequired = false;
    user.regionStreak = undefined;
    const audits = ctx.auditLogs.length;
    try {
      appendAuditLog(actor(req), 'REGION_REVIEW_DISMISS', 'user', user.id, { reason: body.data.reason, streak: before.streak ?? null });
      persistState();
    } catch (error) {
      user.regionReviewRequired = before.flag; user.regionStreak = before.streak;
      ctx.auditLogs.splice(0, ctx.auditLogs.length - audits);
      throw error;
    }
    res.json({ id: user.id, regionReviewRequired: false });
  });

  app.get('/api/admin/regions/policy', ...review, (_req, res) => res.json(regionPolicy));
}
