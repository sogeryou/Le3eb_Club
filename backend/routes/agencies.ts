import { notifyAgency } from '../domain/agencyNotifications.js';
import { changeLeadership } from '../domain/agencyAdministration.js';
import { AGENCY_COMMISSION_DEFAULT_RATE_BPS } from '../../shared/agencyAttribution.js';
import { approveLeave, cooldownDays, effectiveLeave, independentLeaveReviewer, openLeave, transitionLeave, type LeaveRow } from '../domain/agencyLeave.js';
import { randomUUID } from 'node:crypto';
import type express from 'express';
import { z } from 'zod';
import {
  AGENCY_API_ROUTES as R, ADMIN_AGENCY_API_ROUTES as Admin, AGENCY_ERROR_CODES as E,
  AGENCY_IDEMPOTENCY_HEADER, AGENCY_INVITATION_TTL_MS, AGENCY_JOIN_REQUEST_TTL_MS,
  AgencyAdminTransferOwnerInputSchema, AgencyAdminDissolveInputSchema,
  AgencyAdminConfigPatchInputSchema, AgencyLeaveCreateInputSchema, AgencyLeaveAppealInputSchema, AgencyPlatformLeaveDecisionInputSchema,
  AgencyIdempotencyKeySchema, AgencyDecisionInputSchema, AgencyProfileInputSchema, AgencyResubmitCreationInputSchema,
  AgencyWithdrawInputSchema, AgencySearchQuerySchema, AgencyMemberFilterSchema, AgencyInvitationCreateInputSchema,
  AgencyInvitationRespondInputSchema, AgencyInvitationRevokeInputSchema, type AgencyMembership,
} from '../../shared/agency.js';
import type { AppContext } from '../app/context.js';
import {
  agencyAccess, selfServiceAgencies, activeMembership, admit, AgencyError, allocatePublicId, available, invitePending, joinPending, removeMember,
  requireEligible, validateAgencyState, type AgencyApplicationRow, type AgencyRow, type AgencyState, type InvitationRow, type ProfileChangeRow,
} from '../domain/agencies.js';
import { agencyViews, profileChangeView } from '../domain/agencyViews.js';
import { ownedImage, readPlayerImage } from '../storage/playerImages.js';
import { hashPayload } from './playerWrites.js';
import { rejectIfWordlistBlocked } from '../domain/contentWordlist.js';

const actor = (req: express.Request) => (req as express.Request & { authUserId: string }).authUserId;
const forbidden = () => new AgencyError(E.FORBIDDEN, 403);
const invalid = (field: string) => new AgencyError(E.VALIDATION_FAILED, 422, { field });
function checkVersion(row: { version: number; status: string }, version: number) {
  if (row.version !== version) throw new AgencyError(E.VERSION_CONFLICT, 409, {
    currentVersion: row.version, currentStatus: row.status,
  });
}

function page<T extends { id: string }, V>(req: express.Request, rows: T[], view: (row: T) => V) {
  const { cursor } = req.query;
  const size = Number(req.query.limit ?? 30);
  if (!Number.isInteger(size) || size < 1 || size > 100) throw invalid('limit');
  const start = cursor ? rows.findIndex(r => r.id === cursor) + 1 : 0;
  if (cursor && !start) throw invalid('cursor');
  const slice = rows.slice(start, start + size);
  return { items: slice.map(view), nextCursor: start + size < rows.length ? slice.at(-1)!.id : null };
}

export function registerAgencyRoutes(app: express.Application, ctx: AppContext, state: AgencyState) {
  const { authMiddleware: auth, getUserById: user } = ctx;
  const superAdmin = (id: string) => {
    const u = user(id);
    return available(u) && u.role === 'ADMIN' && u.adminRoleTemplate === 'SUPER_ADMIN';
  };
  const owner = (id: string, agencyId: string) => {
    const binding = ctx.playerMembership?.(id);
    if (!binding || binding.ownerId !== id || binding.agencyId !== agencyId) throw forbidden();
  };
  const handle = (fn: (req: express.Request, res: express.Response) => unknown): express.RequestHandler =>
    async (req, res, next) => {
      try {
        await fn(req, res);
      } catch (e) {
        if (e instanceof AgencyError) return void ctx.sendError(res, e.status, e.code, e.message, e.details);
        if (e instanceof z.ZodError) {
          const field = String(e.issues[0].path[0] ?? 'body');
          const code = field === 'reason' && !String(req.body?.reason ?? '').trim() ? E.REASON_REQUIRED : E.VALIDATION_FAILED;
          return void ctx.sendError(res, 422, code, e.issues[0].message, { field });
        }
        next(e);
      }
    };

  // The runtime persists one JSON snapshot. Keep validation, transition, audit and
  // durable replay result synchronous after any asynchronous media verification.
  function write(req: express.Request, res: express.Response, action: string,
    change: (s: AgencyState, now: number) => { target: string; body: Record<string, unknown>; status?: number;
      leadership?: { previousOwnerId: string; nextOwnerId: string | null; reason: string } }) {
    const id = actor(req);
    if (!available(user(id))) throw forbidden();
    const key = AgencyIdempotencyKeySchema.safeParse(req.get(AGENCY_IDEMPOTENCY_HEADER));
    if (!key.success) throw new AgencyError(E.IDEMPOTENCY_KEY_REQUIRED, 422);
    const recordId = JSON.stringify([id, action, key.data]);
    const requestHash = hashPayload([req.params, req.body ?? {}]);
    const prior = state.agencyWrites.find(w => w.id === recordId);
    if (prior) {
      if (prior.requestHash !== requestHash) throw new AgencyError(E.IDEMPOTENCY_CONFLICT);
      return res.status(prior.statusCode).json(prior.responseBody);
    }
    const { agencies, agencyApplications, agencyInvitations, agencyMemberships, agencyCooldowns, agencyWrites } = state;
    const before = { agencies, agencyApplications, agencyInvitations, agencyMemberships, agencyCooldowns, agencyWrites };
    const next = { ...structuredClone({ agencies, agencyApplications, agencyInvitations, agencyMemberships, agencyCooldowns }),
      agencyWrites: agencyWrites.slice() };
    const now = Date.now();
    const { body, target, leadership, status = 200 } = change(next, now);
    validateAgencyState(next);
    next.agencyWrites.push({ id: recordId, userId: id, scope: action, requestKey: key.data, requestHash,
      statusCode: status, responseBody: body, createdAt: now });
    const detached = leadership ? ctx.playerApplications.filter(r => r.agencyId === target && r.status === 'PENDING_REVIEW' &&
      (!leadership.nextOwnerId || r.userId === leadership.nextOwnerId)).map(row => ({
        row, agencyId: row.agencyId, membershipId: row.membershipId,
      })) : [];
    const length = ctx.auditLogs.length;
    try {
      for (const { row } of detached) {
        if (!leadership?.nextOwnerId) delete row.agencyId;
        delete row.membershipId;
      }
      Object.assign(state, next);
      ctx.appendAuditLog(id, action, 'agency', target, { status: body.status, version: body.version, ...leadership,
        ...(action === 'AGENCY_PROVISIONED' ? { ownerId: next.agencies[0].ownerId } : {}) });
      ctx.persistState();
    } catch (e) {
      for (const { row, agencyId, membershipId } of detached) Object.assign(row, { agencyId, membershipId });
      Object.assign(state, before);
      ctx.auditLogs.splice(0, ctx.auditLogs.length - length);
      throw e;
    }
    notifyAgency(ctx, before, state, now);
    return res.status(status).json(body);
  }

  app.use(['/api/agencies', '/api/admin/agencies'], (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });

  app.get(R.getCover.path, (req, res, next) => req.headers.authorization ? auth(req, res, next) : next(), handle(async (req, res) => {
    const key = req.params.key;
    const id = key.split('/')[1];
    const allowed = () => {
      if (!ownedImage(key, id, 'agency_cover') || !user(id)) return false;
      if (state.agencies.some(a => a.status === 'ACTIVE' && a.profile.coverKey === key)) return true;
      if (user(id)?.deletion) return false;
      const viewer = actor(req);
      if (!viewer) return false;
      const binding = ctx.playerMembership?.(id);
      if (binding?.ownerId === id && (viewer === id || superAdmin(viewer)) &&
        state.agencies.some(a => a.id === binding.agencyId && a.pendingCover?.key === key &&
          a.pendingCover.submittedBy === id && a.pendingCover.membershipId === binding.membershipId)) return true;
      return state.agencyApplications.some(r => r.type === 'CREATE_AGENCY' && r.userId === id &&
        r.profile?.coverKey === key && ((r.status === 'PENDING_REVIEW' && (viewer === id || superAdmin(viewer))) ||
          (r.status === 'REJECTED' && viewer === id)));
    };
    if (!allowed()) return res.sendStatus(404);
    const file = await readPlayerImage(key, id, 'agency_cover');
    if (!file || !allowed()) return res.sendStatus(404);
    res.set('X-Content-Type-Options', 'nosniff').type(file.mime).send(file.bytes);
  }));

  // Cover images remain readable. Every other client agency route needs live membership privileges.
  app.use('/api/agencies', auth, (req, res, next) => {
    const account = user(actor(req));
    if (!available(account) || !agencyAccess(state, account)) {
      return ctx.sendError(res, 403, E.FORBIDDEN, 'Player or agency owner required');
    }
    next();
  });

  app.get(R.entry.path, handle((req, res) => res.json(agencyViews(ctx, state, actor(req), Date.now()).entry())));
  app.get(R.search.path, handle((req, res) => {
    const id = actor(req);
    const region = user(id)?.region;
    if (!region) throw new AgencyError(E.REGION_UNPLACED);
    const { q } = AgencySearchQuerySchema.parse(req.query);
    const rows = state.agencies.filter(a => a.status === 'ACTIVE' && a.region === region &&
      (a.publicId === q || a.ownerId === q || a.profile.name.toLowerCase().includes(q.toLowerCase())));
    res.json(page(req, rows, agencyViews(ctx, state, id, Date.now()).searchResult));
  }));
  app.get(R.myApplications.path, handle((req, res) => {
    const id = actor(req);
    res.json(page(req, state.agencyApplications.filter(r => r.userId === id), agencyViews(ctx, state, id, Date.now()).application));
  }));
  function adminFields(view: ReturnType<typeof agencyViews>, agencyId: string | undefined, applicant: string, name?: string) {
    const agency = agencyId ? view.getAgency(agencyId) : undefined;
    return {
      agencyId: agencyId ?? null, agencyName: name ?? agency?.profile.name,
      ownerUserId: agency?.status === 'ACTIVE' ? agency.ownerId : null,
      applicant: { ...view.person(applicant), region: user(applicant)?.region ?? null },
    };
  }

  const provisionInput = AgencyProfileInputSchema.omit({ coverKey: true }).extend({
    ownerId: z.string().trim().min(1).max(128),
  }).strict();
  app.post(Admin.provision.path, auth, handle((req, res) => {
    const id = actor(req);
    if (!superAdmin(id)) throw forbidden();
    const { ownerId, name, intro } = provisionInput.parse(req.body);
    if (rejectIfWordlistBlocked(ctx, res, 'name', name) || rejectIfWordlistBlocked(ctx, res, 'intro', intro)) return;
    write(req, res, 'AGENCY_PROVISIONED', (s, now) => {
      const appointed = user(ownerId);
      if (!available(appointed) || appointed.deletionReview || appointed.role === 'ADMIN') throw invalid('ownerId');
      const region = requireEligible(s, appointed, now);
      const agency: AgencyRow = { id: randomUUID(), publicId: allocatePublicId(s), ownerId,
        status: 'ACTIVE', region, profile: { name, intro }, version: 1, createdAt: now };
      admit(s, agency, appointed, now);
      s.agencies.unshift(agency);
      return { target: agency.id, status: 201, body: { ...agencyViews(ctx, s, id, now).summary(agency), version: agency.version } };
    });
  }));

  app.get(Admin.listAgencies.path, auth, handle((req, res) => {
    if (!superAdmin(actor(req))) throw forbidden();
    const view = agencyViews(ctx, state, actor(req), Date.now());
    const q = req.query.q ? AgencySearchQuerySchema.parse(req.query).q.toLowerCase() : '';
    const rows = state.agencies.filter(a => (!req.query.status || req.query.status === a.status) &&
      (!q || a.publicId === q || a.ownerId.toLowerCase() === q || a.profile.name.toLowerCase().includes(q)));
    res.json(page(req, rows, a => ({ ...view.summary(a), version: a.version })));
  }));
  app.get(Admin.listMembers.path, auth, handle((req, res) => {
    if (!superAdmin(actor(req))) throw forbidden();
    const view = agencyViews(ctx, state, actor(req), Date.now());
    res.json(page(req, view.members(view.getAgency(req.params.agencyId).id), view.member));
  }));
  app.get(Admin.listInvitations.path, auth, handle((req, res) => {
    if (!superAdmin(actor(req))) throw forbidden();
    const view = agencyViews(ctx, state, actor(req), Date.now());
    const rows = state.agencyInvitations.filter(r => (!req.query.agencyId || req.query.agencyId === r.agencyId) &&
      (!req.query.status || req.query.status === view.invitation(r).status));
    res.json(page(req, rows, r => ({ ...view.invitation(r), allowedActions: [] })));
  }));

  const leadership = (transfer: boolean) => handle((req, res) => {
    const id = actor(req);
    if (!superAdmin(id)) throw forbidden();
    const target = transfer ? AgencyAdminTransferOwnerInputSchema.parse(req.body) : undefined;
    const input = target ?? AgencyAdminDissolveInputSchema.parse(req.body);
    write(req, res, transfer ? 'AGENCY_OWNER_TRANSFERRED' : 'AGENCY_DISSOLVED', (s, now) => {
      const view = agencyViews(ctx, s, id, now);
      const agency = view.getAgency(req.params.agencyId);
      checkVersion(agency, input.expectedVersion);
      const previousOwnerId = agency.ownerId;
      changeLeadership(s, agency, id, now, user, target);
      return { target: agency.id, body: { ...view.summary(agency), version: agency.version },
        leadership: { previousOwnerId, nextOwnerId: target?.targetUserId ?? null, reason: input.reason } };
    });
  });
  app.post(Admin.transferOwner.path, auth, leadership(true));
  app.post(Admin.dissolveAgency.path, auth, leadership(false));

  app.get(Admin.listCreateApplications.path, auth, handle((req, res) => {
    if (!superAdmin(actor(req))) throw forbidden();
    const view = agencyViews(ctx, state, actor(req), Date.now());
    const rows = state.agencyApplications.filter(r => r.type === 'CREATE_AGENCY' && (!req.query.status || r.status === req.query.status));
    res.json(page(req, rows, r => ({ ...view.creation(r), canApprove: selfServiceAgencies, ...adminFields(view, r.agencyId, r.userId, r.profile!.name) })));
  }));

  const creation = (resubmit: boolean) => handle(async (req, res) => {
    if (!selfServiceAgencies) throw forbidden();
    const id = actor(req);
    const profile = AgencyProfileInputSchema.parse(req.body);
    const update = resubmit ? AgencyResubmitCreationInputSchema.parse(req.body) : undefined;
    if (profile.coverKey && !await readPlayerImage(profile.coverKey, id, 'agency_cover')) {
      throw new AgencyError(E.COVER_INVALID, 422, { field: 'cover' });
    }
    if (rejectIfWordlistBlocked(ctx, res, 'name', profile.name)) return;
    if (rejectIfWordlistBlocked(ctx, res, 'intro', profile.intro)) return;
    write(req, res, update ? 'AGENCY_RESUBMIT' : 'AGENCY_CREATE', (s, now) => {
      const region = requireEligible(s, user(id), now);
      const row: AgencyApplicationRow = { id: randomUUID(), userId: id, type: 'CREATE_AGENCY', region,
        profile, status: 'PENDING_REVIEW', version: 1, submittedAt: now };
      if (update) {
        const index = s.agencyApplications.findIndex(r => r.id === req.params.applicationId && r.type === row.type && r.userId === id);
        const old = s.agencyApplications[index];
        if (!old) throw new AgencyError(E.APPLICATION_NOT_FOUND, 404);
        checkVersion(old, update.expectedVersion);
        if (old.status !== 'REJECTED') throw new AgencyError(E.REQUEST_ALREADY_DECIDED);
        row.id = old.id;
        row.version = old.version + 1;
        profile.coverKey ??= old.profile?.coverKey;
        row.history = [...old.history ?? [], { profile: old.profile!, submittedAt: old.submittedAt,
          decision: old.decision!, reviewerId: old.reviewerId!, version: old.version }];
        s.agencyApplications.splice(index, 1);
      }
      s.agencyApplications.unshift(row);
      return { target: row.id, body: agencyViews(ctx, s, id, now).creation(row), status: update ? 200 : 201 };
    });
  });
  app.post(R.submitCreation.path, creation(false));
  app.put(R.resubmitCreation.path, creation(true));

  app.post(Admin.decideCreateApplication.path, auth, handle((req, res) => {
    const id = actor(req);
    if (!superAdmin(id)) throw forbidden();
    const input = AgencyDecisionInputSchema.parse(req.body);
    if (!selfServiceAgencies && input.action === 'APPROVE') throw forbidden();
    write(req, res, 'AGENCY_CREATION_DECISION', (s, now) => {
      const row = s.agencyApplications.find(r => r.type === 'CREATE_AGENCY' && r.id === req.params.applicationId);
      if (!row) throw new AgencyError(E.APPLICATION_NOT_FOUND, 404);
      if (row.userId === id) throw new AgencyError(E.SELF_REVIEW_FORBIDDEN, 403);
      if (row.status !== 'PENDING_REVIEW') throw new AgencyError(E.REQUEST_ALREADY_DECIDED);
      checkVersion(row, input.expectedVersion);
      if (input.action === 'APPROVE') {
        const agency: AgencyRow = { id: randomUUID(), publicId: allocatePublicId(s), ownerId: row.userId,
          status: 'ACTIVE', region: row.region, profile: row.profile!, version: 1, createdAt: now };
        admit(s, agency, user(row.userId)!, now, row.id);
        s.agencies.unshift(agency);
        row.agencyId = agency.id;
      }
      row.version++;
      row.status = input.action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      row.reviewerId = id;
      row.decision = { action: input.action, source: 'PLATFORM', decidedAt: now,
        ...(input.action === 'REJECT' ? { reason: input.reason } : {}) };
      const view = agencyViews(ctx, s, id, now);
      return { target: row.id, body: { ...view.creation(row), ...adminFields(view, row.agencyId, row.userId, row.profile!.name) } };
    });
  }));

  app.post(R.applyToJoin.path, handle((req, res) => {
    const id = actor(req);
    write(req, res, 'AGENCY_APPLY_JOIN', (s, now) => {
      const view = agencyViews(ctx, s, id, now);
      const agency = view.getAgency(req.params.agencyId);
      if (agency.status !== 'ACTIVE') throw new AgencyError(E.DISSOLVED);
      const region = requireEligible(s, user(id), now, agency.region);
      if (s.agencyApplications.some(r => r.userId === id && r.agencyId === agency.id && joinPending(r, now))) {
        throw new AgencyError(E.JOIN_REQUEST_EXISTS);
      }
      const row: AgencyApplicationRow = { id: randomUUID(), userId: id, type: 'JOIN_AGENCY', agencyId: agency.id,
        region, version: 1, submittedAt: now, expiresAt: now + AGENCY_JOIN_REQUEST_TTL_MS, status: 'PENDING_REVIEW' };
      s.agencyApplications.unshift(row);
      return { target: row.id, status: 201, body: view.application(row) };
    });
  }));

  const withdraw = (type: AgencyApplicationRow['type']) => handle((req, res) => {
    const id = actor(req);
    const { expectedVersion } = AgencyWithdrawInputSchema.parse(req.body);
    write(req, res, 'AGENCY_WITHDRAW_' + type, (s, now) => {
      const row = s.agencyApplications.find(r => r.userId === id && r.id === req.params.applicationId && r.type === type);
      if (!row) throw new AgencyError(E.APPLICATION_NOT_FOUND, 404);
      if (row.status !== 'PENDING_REVIEW' || (row.expiresAt && row.expiresAt <= now)) throw new AgencyError(E.REQUEST_ALREADY_DECIDED);
      checkVersion(row, expectedVersion);
      row.status = 'WITHDRAWN';
      row.version++;
      return { target: row.id, body: agencyViews(ctx, s, id, now).application(row) };
    });
  });
  app.post(R.withdrawCreation.path, withdraw('CREATE_AGENCY'));
  app.post(R.withdrawJoinRequest.path, withdraw('JOIN_AGENCY'));

  const config = (s: AgencyState) => ({
    leaveCooldownDays: cooldownDays(s), updatedAt: s.agencyCooldowns[0]?.updatedAt ?? 0,
    defaultCommissionRateBps: AGENCY_COMMISSION_DEFAULT_RATE_BPS, nextEffectiveAt: null,
  });
  app.get(Admin.getConfig.path, auth, handle((req, res) => {
    if (!superAdmin(actor(req))) throw forbidden();
    res.json(config(state));
  }));
  app.patch(Admin.updateConfig.path, auth, handle((req, res) => {
    const id = actor(req);
    if (!superAdmin(id)) throw forbidden();
    const input = AgencyAdminConfigPatchInputSchema.parse(req.body);
    const days = input.leaveCooldownDays;
    if (days === undefined || input.agencyId || input.defaultCommissionRateBps !== undefined ||
        input.agencyCommissionRateBps !== undefined) throw invalid('leaveCooldownDays');
    write(req, res, 'AGENCY_COOLDOWN_CHANGE', (s, now) => {
      const target = randomUUID();
      s.agencyCooldowns.unshift({ id: target, userId: id, leaveCooldownDays: days, reason: input.reason, updatedAt: now });
      return { target, body: config(s) };
    });
  }));

  app.post(R.requestLeave.path, handle((req, res) => {
    const id = actor(req);
    const input = AgencyLeaveCreateInputSchema.parse(req.body);
    write(req, res, 'AGENCY_LEAVE_REQUEST', (s, now) => {
      const member = activeMembership(s, id);
      if (!member || member.agencyId !== req.params.agencyId) throw new AgencyError(E.MEMBER_GONE);
      const view = agencyViews(ctx, s, id, now);
      const agency = view.getAgency(member.agencyId);
      if (agency.ownerId === id) throw new AgencyError(E.OWNER_CANNOT_LEAVE);
      if (agency.status !== 'ACTIVE' || user(id)?.region !== agency.region) throw forbidden();
      const rows = member.leaveRequests ??= [];
      if (rows.some(openLeave)) throw new AgencyError(E.LEAVE_REQUEST_EXISTS);
      const row: LeaveRow = { reasonCode: input.reasonCode, note: input.note, id: randomUUID(), status: 'WAITING_OWNER', version: 1, submittedAt: now };
      rows.unshift(row);
      return { target: row.id, status: 201, body: view.leave(member, row, 'member') };
    });
  }));

  const leaveQueue = (platform: boolean) => handle((req, res) => {
    const id = actor(req);
    if (platform) {
      if (!superAdmin(id)) throw forbidden();
    } else owner(id, req.params.agencyId);
    const now = Date.now();
    const view = agencyViews(ctx, state, id, now);
    const rows = state.agencyMemberships.filter(m => platform || (m.agencyId === req.params.agencyId && m.leftAt == null))
      .flatMap(m => (m.leaveRequests ?? []).map(r => ({ id: r.id, member: m, row: effectiveLeave(r, now) })))
      .filter(({ row }) => (!platform || row.escalation) && (!req.query.status || req.query.status === row.status))
      .sort((a, b) => b.row.submittedAt - a.row.submittedAt);
    res.json(page(req, rows, item => ({
      ...view.leave(item.member, item.row, platform ? 'platform' : 'owner'),
      ...(platform ? adminFields(view, item.member.agencyId, item.member.userId) : {}),
    })));
  });
  app.get(R.leaveRequests.path, leaveQueue(false));
  app.get(Admin.listLeaveRequests.path, auth, leaveQueue(true));

  const leaveAction = (action: 'withdraw' | 'appeal' | 'owner' | 'platform') => handle((req, res) => {
    const id = actor(req);
    const { requestId } = req.params;
    const original = state.agencyMemberships.find(m => m.leaveRequests?.some(r => r.id === requestId));
    const self = action === 'withdraw' || action === 'appeal';
    if (action === 'platform' && !superAdmin(id)) throw forbidden();
    if (!original || (self && original.userId !== id)) throw new AgencyError(E.LEAVE_REQUEST_NOT_FOUND, 404);
    if (!self && original.userId === id) throw new AgencyError(E.SELF_REVIEW_FORBIDDEN, 403);
    if (action === 'platform') {
      // Check the live owner before write() can replay an earlier successful decision.
      const agency = state.agencies.find(a => a.id === original.agencyId);
      const row = original.leaveRequests!.find(r => r.id === requestId)!;
      if (!agency || agency.ownerId === id || row.ownerReviewerId === id) throw forbidden();
    }
    if (action === 'owner') {
      owner(id, original.agencyId);
      // Do not replay a cached private decision once this membership has ended.
      if (original.leftAt != null) throw new AgencyError(E.MEMBER_GONE);
    }
    write(req, res, 'AGENCY_LEAVE_' + action.toUpperCase(), (s, now) => {
      const member = activeMembership(s, original.userId);
      if (!member || member.id !== original.id) throw new AgencyError(E.MEMBER_GONE);
      const view = agencyViews(ctx, s, id, now);
      const agency = view.getAgency(member.agencyId);
      if (agency.ownerId === member.userId) throw new AgencyError(E.OWNER_CANNOT_LEAVE);
      if (agency.status !== 'ACTIVE') throw new AgencyError(E.DISSOLVED);
      const row = member.leaveRequests!.find(r => r.id === requestId)!;
      Object.assign(row, effectiveLeave(row, now));
      if (!openLeave(row)) throw new AgencyError(E.REQUEST_ALREADY_DECIDED);
      const { expectedVersion } = AgencyWithdrawInputSchema.parse(req.body);
      checkVersion(row, expectedVersion);
      if (action === 'withdraw') {
        transitionLeave(row, 'WITHDRAWN');
        row.withdrawnAt = now;
      } else if (action === 'appeal') {
        const input = AgencyLeaveAppealInputSchema.parse(req.body);
        if (row.status !== 'OWNER_REJECTED') throw new AgencyError(E.LEAVE_NOT_ESCALATED);
        transitionLeave(row, 'WAITING_PLATFORM');
        row.escalation = 'APPEAL';
        row.escalatedAt = now;
        row.appealNote = input.note;
      } else if (action === 'owner') {
        if (row.status !== 'WAITING_OWNER') throw new AgencyError(E.REQUEST_ALREADY_DECIDED);
        const input = AgencyDecisionInputSchema.parse(req.body);
        row.ownerReviewerId = id;
        row.ownerDecision = { action: input.action, source: 'OWNER', decidedAt: now, reason: input.reason || undefined };
        transitionLeave(row, input.action === 'APPROVE' ? 'WAITING_PLATFORM' : 'OWNER_REJECTED');
        if (input.action === 'APPROVE') {
          row.escalation = 'OWNER_APPROVED';
          row.escalatedAt = now;
        }
      } else {
        if (row.status !== 'WAITING_PLATFORM' || !row.escalation || row.escalation !== req.body.escalation) {
          throw new AgencyError(E.LEAVE_NOT_ESCALATED);
        }
        if (!independentLeaveReviewer(row, agency.ownerId, id)) throw forbidden();
        const input = AgencyPlatformLeaveDecisionInputSchema.parse(req.body);
        row.platformReviewerId = id;
        row.platformDecision = { action: input.action, source: 'PLATFORM', decidedAt: now, reason: input.reason || undefined };
        if (input.action === 'APPROVE') approveLeave(member, row, cooldownDays(s), now);
        else transitionLeave(row, 'PLATFORM_REJECTED');
      }
      return { target: row.id, body: view.leave(member, row, action === 'owner' || action === 'platform' ? action : 'member') };
    });
  });
  app.post(R.withdrawLeave.path, leaveAction('withdraw'));
  app.post(R.appealLeave.path, leaveAction('appeal'));
  app.post(R.decideLeaveRequest.path, leaveAction('owner'));
  app.post(Admin.decideLeaveRequest.path, auth, leaveAction('platform'));

  const joinQueue = (platform: boolean) => handle((req, res) => {
    const id = actor(req);
    if (platform) {
      if (!superAdmin(id)) throw forbidden();
    } else owner(id, req.params.agencyId);
    const now = Date.now();
    const view = agencyViews(ctx, state, id, now);
    const rows = state.agencyApplications.filter(r => {
      if (r.type !== 'JOIN_AGENCY' || (!platform && r.agencyId !== req.params.agencyId)) return false;
      const status = r.status === 'PENDING_REVIEW' && !joinPending(r, now) ? 'EXPIRED' : r.status;
      return !req.query.status || status === req.query.status;
    });
    res.json(page(req, rows, row => ({
      ...view.application(row), ...(platform ? adminFields(view, row.agencyId, row.userId) : {}),
      applicant: { ...view.person(row.userId), platformRole: view.platformRole(row.userId),
        ...(platform ? { region: user(row.userId)?.region ?? null } : {}) },
      allowedActions: (!platform || selfServiceAgencies) && joinPending(row, now) && row.userId !== id ? ['APPROVE', 'REJECT'] : [],
    })));
  });
  app.get(R.joinRequests.path, joinQueue(false));
  app.get(Admin.listJoinRequests.path, auth, joinQueue(true));

  const decideJoin = (platform: boolean) => handle((req, res) => {
    const id = actor(req);
    const { applicationId } = req.params;
    if (platform && (!selfServiceAgencies || !superAdmin(id))) throw forbidden();
    const original = state.agencyApplications.find(r => r.type === 'JOIN_AGENCY' && r.id === applicationId);
    if (!original) throw new AgencyError(E.APPLICATION_NOT_FOUND, 404);
    if (original.userId === id) throw new AgencyError(E.SELF_REVIEW_FORBIDDEN, 403);
    if (!platform) owner(id, original.agencyId!);
    const input = AgencyDecisionInputSchema.parse(req.body);
    const source = platform ? 'PLATFORM' : 'OWNER';
    write(req, res, 'AGENCY_JOIN_DECISION_' + source, (s, now) => {
      const row = s.agencyApplications.find(r => r.id === applicationId)!;
      if (!joinPending(row, now)) throw new AgencyError(E.REQUEST_ALREADY_DECIDED);
      checkVersion(row, input.expectedVersion);
      const view = agencyViews(ctx, s, id, now);
      const agency = view.getAgency(row.agencyId!);
      if (agency.status !== 'ACTIVE') throw new AgencyError(E.DISSOLVED);
      row.version++;
      row.reviewerId = id;
      row.decision = { action: input.action, source, decidedAt: now,
        ...(input.action === 'REJECT' ? { reason: input.reason } : {}) };
      // Mark this request first so admit only closes competing intents.
      row.status = input.action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      if (input.action === 'APPROVE') {
        if (!selfServiceAgencies && user(row.userId)?.role !== 'PLAYER') throw forbidden();
        if (agency.region !== row.region) throw new AgencyError(E.REGION_MISMATCH);
        admit(s, agency, user(row.userId)!, now);
      }
      return { target: row.id, body: view.application(row) };
    });
  });
  app.post(R.decideJoinRequest.path, decideJoin(false));
  app.post(Admin.decideJoinRequest.path, auth, decideJoin(true));

  app.post(R.submitProfileChange.path, handle(async (req, res) => {
    const id = actor(req);
    const { agencyId } = req.params;
    owner(id, agencyId);
    const membershipId = ctx.playerMembership!(id)!.membershipId;
    const baseVersion = state.agencies.find(a => a.id === agencyId)!.version;
    const profile = AgencyProfileInputSchema.parse(req.body);
    if (profile.coverKey && !await readPlayerImage(profile.coverKey, id, 'agency_cover')) {
      throw new AgencyError(E.COVER_INVALID, 422, { field: 'cover' });
    }
    owner(id, agencyId);
    if (ctx.playerMembership!(id)?.membershipId !== membershipId) throw forbidden();
    // Only the text this change edits is checked against the wordlist.
    const current = state.agencies.find(a => a.id === agencyId)!.profile;
    if (rejectIfWordlistBlocked(ctx, res, 'name', profile.name, current.name)) return;
    if (rejectIfWordlistBlocked(ctx, res, 'intro', profile.intro, current.intro)) return;
    write(req, res, 'AGENCY_PROFILE_SUBMIT', (s, now) => {
      const agency = agencyViews(ctx, s, id, now).getAgency(agencyId);
      checkVersion(agency, baseVersion);
      const changes = agency.profileChanges ??= [];
      if (changes.some(r => r.status === 'PENDING_REVIEW')) throw new AgencyError(E.PROFILE_CHANGE_PENDING);
      if (profile.coverKey && profile.coverKey !== agency.profile.coverKey) {
        agency.pendingCover = { key: profile.coverKey, submittedBy: id, membershipId };
      }
      profile.coverKey ??= agency.profile.coverKey;
      const row: ProfileChangeRow = {
        changeId: randomUUID(), agencyId, submittedBy: id, membershipId, submittedAt: now,
        baseVersion, version: 1, status: 'PENDING_REVIEW', profile, previousProfile: { ...agency.profile },
      };
      changes.unshift(row);
      return { target: row.changeId, status: 201, body: profileChangeView(row) };
    });
  }));

  const currentSubmitter = (row: ProfileChangeRow) => {
    const binding = ctx.playerMembership?.(row.submittedBy);
    return binding?.ownerId === row.submittedBy && binding.agencyId === row.agencyId &&
      binding.membershipId === row.membershipId;
  };

  app.get(Admin.listProfileChanges.path, auth, handle((req, res) => {
    const id = actor(req);
    if (!superAdmin(id)) throw forbidden();
    const view = agencyViews(ctx, state, id, Date.now());
    const rows = state.agencies.flatMap(a => a.profileChanges ?? [])
      .filter(r => !req.query.status || r.status === req.query.status)
      .sort((a, b) => b.submittedAt - a.submittedAt)
      .map(row => ({ id: row.changeId, row }));
    res.json(page(req, rows, r => ({
      ...profileChangeView(r.row, currentSubmitter(r.row) ? id : undefined),
      ...adminFields(view, r.row.agencyId, r.row.submittedBy),
    })));
  }));

  app.post(Admin.decideProfileChange.path, auth, handle((req, res) => {
    const id = actor(req);
    if (!superAdmin(id)) throw forbidden();
    const input = AgencyDecisionInputSchema.parse(req.body);
    write(req, res, 'AGENCY_PROFILE_DECISION', (s, now) => {
      const agency = s.agencies.find(a => a.profileChanges?.some(r => r.changeId === req.params.changeId));
      const row = agency?.profileChanges?.find(r => r.changeId === req.params.changeId);
      if (!agency || !row) throw new AgencyError(E.PROFILE_CHANGE_NOT_FOUND, 404);
      if (row.submittedBy === id || agency.ownerId === id) throw new AgencyError(E.SELF_REVIEW_FORBIDDEN, 403);
      if (row.status !== 'PENDING_REVIEW') throw new AgencyError(E.REQUEST_ALREADY_DECIDED);
      checkVersion(row, input.expectedVersion);
      checkVersion(agency, row.baseVersion);
      if (row.agencyId !== agency.id || !currentSubmitter(row) || agency.status !== 'ACTIVE') throw forbidden();
      if (input.action === 'APPROVE') {
        agency.profile = { ...row.profile };
        agency.version++;
      }
      delete agency.pendingCover;
      row.version++;
      row.reviewerId = id;
      row.status = input.action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      row.decision = { action: input.action, source: 'PLATFORM', decidedAt: now,
        ...(input.action === 'REJECT' ? { reason: input.reason } : {}) };
      return { target: row.changeId, body: profileChangeView(row) };
    });
  }));

  const listInvitations = (sent: boolean) => handle((req, res) => {
    const id = actor(req);
    if (sent) owner(id, req.params.agencyId);
    const rows = state.agencyInvitations.filter(r => sent ? r.agencyId === req.params.agencyId : r.userId === id);
    res.json(page(req, rows, agencyViews(ctx, state, id, Date.now()).invitation));
  });
  // Register the literal /me path before :agencyId can capture it.
  app.get(R.myInvitations.path, listInvitations(false));
  app.get(R.invitations.path, listInvitations(true));

  function invitee(s: AgencyState, id: string, agency: AgencyRow, now: number) {
    const target = user(id);
    if (!available(target) || (!selfServiceAgencies && target.role !== 'PLAYER') || target.region !== agency.region) throw new AgencyError(E.INVITEE_NOT_FOUND, 404);
    requireEligible(s, target, now, agency.region);
    return target;
  }
  app.get(R.findInvitee.path, handle((req, res) => {
    const id = actor(req);
    owner(id, req.params.agencyId);
    const view = agencyViews(ctx, state, id, Date.now());
    const target = invitee(state, req.params.userId, view.getAgency(req.params.agencyId), Date.now());
    res.json(view.person(target.id));
  }));
  app.post(R.invite.path, handle((req, res) => {
    const id = actor(req);
    const { agencyId } = req.params;
    owner(id, agencyId);
    const { userId } = AgencyInvitationCreateInputSchema.parse(req.body);
    write(req, res, 'AGENCY_INVITE', (s, now) => {
      const view = agencyViews(ctx, s, id, now);
      invitee(s, userId, view.getAgency(agencyId), now);
      if (s.agencyInvitations.some(r => r.userId === userId && r.agencyId === agencyId && invitePending(r, now))) {
        throw new AgencyError(E.INVITATION_EXISTS);
      }
      const row: InvitationRow = { id: randomUUID(), userId, senderId: id, agencyId, sentAt: now,
        expiresAt: now + AGENCY_INVITATION_TTL_MS, version: 1, status: 'PENDING' };
      s.agencyInvitations.unshift(row);
      return { target: row.id, body: view.invitation(row), status: 201 };
    });
  }));

  const respond = (revoke: boolean) => handle((req, res) => {
    const id = actor(req);
    const invitationId = req.params.invitationId;
    const original = state.agencyInvitations.find(r => r.id === invitationId);
    if (!original || (!revoke && original.userId !== id)) throw new AgencyError(E.INVITATION_NOT_FOUND, 404);
    if (revoke) owner(id, original.agencyId);
    const input = revoke ? { ...AgencyInvitationRevokeInputSchema.parse(req.body), action: 'REVOKE' as const } :
      AgencyInvitationRespondInputSchema.parse(req.body);
    write(req, res, revoke ? 'AGENCY_REVOKE' : 'AGENCY_RESPOND', (s, now) => {
      const row = s.agencyInvitations.find(r => r.id === invitationId)!;
      if (!invitePending(row, now)) throw new AgencyError(E.INVITATION_UNAVAILABLE);
      checkVersion(row, input.expectedVersion);
      const view = agencyViews(ctx, s, id, now);
      if (input.action === 'ACCEPT') {
        const agency = view.getAgency(row.agencyId);
        const binding = ctx.playerMembership?.(row.senderId);
        if (row.senderId !== agency.ownerId || binding?.agencyId !== agency.id) throw new AgencyError(E.INVITATION_UNAVAILABLE);
        row.status = 'ACCEPTED';
        admit(s, agency, user(id)!, now);
      } else {
        row.status = revoke ? 'REVOKED' : 'DECLINED';
      }
      row.respondedAt = now;
      row.version++;
      return { target: row.id, body: view.invitation(row) };
    });
  });
  app.post(R.revokeInvitation.path, respond(true));
  app.post(R.respondToInvitation.path, respond(false));

  app.get(R.members.path, handle((req, res) => {
    const id = actor(req);
    const { agencyId } = req.params;
    if (activeMembership(state, id)?.agencyId !== agencyId) throw forbidden();
    const view = agencyViews(ctx, state, id, Date.now());
    const agency = view.getAgency(agencyId);
    if (agency.region !== user(id)?.region || agency.status !== 'ACTIVE') throw forbidden();
    const filter = AgencyMemberFilterSchema.parse(req.query.filter ?? 'ALL');
    const q = req.query.q === undefined ? '' : AgencySearchQuerySchema.parse(req.query).q;
    const rows = view.members(agencyId).filter(m => {
      const item = view.member(m);
      return (filter === 'ALL' || filter === item.platformRole + 'S') &&
        (!q || item.userId === q || item.nickname.toLowerCase().includes(q.toLowerCase()));
    });
    res.json(page(req, rows, view.member));
  }));

  app.delete(R.removeMember.path, handle((req, res) => {
    const id = actor(req);
    const { agencyId, membershipId } = req.params;
    owner(id, agencyId);
    write(req, res, 'AGENCY_REMOVE_MEMBER', (s, now) => {
      const agency = agencyViews(ctx, s, id, now).getAgency(agencyId);
      const member = removeMember(s, agency, membershipId, now);
      const body: AgencyMembership = { membershipId, agencyId, joinedAt: member.joinedAt,
        leftAt: member.leftAt, leaveMethod: member.leaveMethod };
      return { target: member.id, body };
    });
  }));
}
