import { masked, snapshot, enabled } from '../domain/payoutAccount.js';
import { payoutAlerts, refundExposure } from '../domain/manualPayout.js';
import { registerAdminModerationContent } from './adminModerationContent.js';
import { adminRegionMatches } from "../domain/regionScope.js";
import {
  applyContentRestore,
  applyContentTakedown,
  deriveTakedownReasonCode,
  findModerationTarget,
  isContentTakenDown,
  serializeModerationReport,
  serveReportAttachment,
} from '../domain/moderation.js';
import { authUserOf } from '../domain/regionScope.js';
import type express from 'express';
import { pushContentNotification } from '../domain/contentNotifications.js';
import type { ModerationTakedownReasonCode } from '../../shared/moderation.js';
import type { ContentNotificationKind } from '../../shared/tickets.js';
import type { AppContext } from '../app/context.js';
import { cursorPaginate, parseSortDir, sortByKey } from './listQuery.js';
import { adminBodies, parseAdminBody } from './adminSchemas.js';
import type { createOrderEnricher } from './adminReports.js';

/** Admin user operations (wallet, vouchers, account status, profile), withdrawals and moderation reports. */
export function registerAdminOperationsRoutes(app: express.Application, ctx: AppContext, enrichOrder: ReturnType<typeof createOrderEnricher>) {
  const {
    users,
    companions,
    orders,
    rechargeOrders,
    walletTransactions,
    diamondWallets,
    withdrawalRequests,
    moderationReports,
    moderationAppeals,
    communityPosts,
    auditLogs,
    persistState,
    authMiddleware,
    requireAdmin,
    sendError,
    getWallet,
    lifetimeRechargeUsdForUser,
    ledger,
    appendAuditLog,
  } = ctx;

  const reportView = (req: express.Request, report: (typeof moderationReports)[number]) => {
    const view = serializeModerationReport(report, 'admin');
    if (authUserOf(req)?.adminRoleTemplate !== 'CONTENT_ADMIN') return view;
    const { id, reporterUserId, targetType, targetId, targetPostId, reason, status, createdAt,
      resolutionNote, actionTaken, resolvedBy, resolvedAt, attachments } = view;
    return { id, reporterUserId, targetType, targetId: targetType === 'ORDER' ? null : targetId,
      targetPostId, reason, status, createdAt, resolutionNote, actionTaken, resolvedBy, resolvedAt, attachments };
  };
  const appealView = (item: (typeof moderationAppeals)[number]) => {
    const { id, targetType, targetId, postId, authorUserId, reason, status, createdAt,
      reviewedAt, reviewedBy, reviewNote, takedownAt } = item;
    return { id, targetType, targetId, postId, authorUserId, reason, status, createdAt,
      reviewedAt, reviewedBy, reviewNote, takedownAt };
  };

  const publicUserFields = (u: (typeof users)[number]) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    region: u.region ?? null,
    nationality: u.nationality ?? null,
    gender: u.gender ?? 'U',
    phone: u.phone || '',
    country: u.country || '',
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt ?? u.createdAt,
    accountStatus: u.accountStatus ?? 'ACTIVE',
    deletion: u.deletion ?? null,
    followCount: u.followCount ?? 0,
    deviceId: u.deviceId || '',
    deviceModel: u.deviceModel || '',
    banModules: u.banModules || {}
  });

  app.get('/api/admin/operations/users', authMiddleware, requireAdmin(), (req, res) => {
    try {
      const limited = authUserOf(req)?.adminRoleTemplate === 'CONTENT_ADMIN';
      const q = String(req.query.q || '').toLowerCase();
      const status = String(req.query.status || '');
      const filtered = users.filter(u => {
        const st = u.accountStatus || 'ACTIVE';
        const matchQ =
          !q ||
          u.id.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          (!limited && u.email.toLowerCase().includes(q));
        const matchStatus = !status || st === status;
        return matchQ && (limited || (matchStatus && adminRegionMatches(req, u.region)));
      });
      const sortDir = parseSortDir(req.query.sortDir);
      const sorted = sortByKey(filtered, limited ? 'id' : 'createdAt', sortDir);
      const pageItems = sorted.map(u => {
        if (limited) return { id: u.id, username: u.username };
        return {
          ...publicUserFields(u),
          coins: getWallet(u.id).balance,
          recoverableDebt: ctx.wallets[u.id]?.recoverableDebt ?? 0,
          diamonds: diamondWallets?.[u.id]?.balance ?? 0,
          lifetimeRechargeUsd: lifetimeRechargeUsdForUser(u.id),
          isCompanion: !!companions.find(c => c.userId === u.id && c.status === 'APPROVED')
        };
      });
      res.json(cursorPaginate(pageItems, req.query.page, req.query.pageSize, req.query.cursor));
    } catch (err: unknown) {
      const message = 'Cannot load users';
      console.error('[admin/operations/users]', err);
      res.status(500).json({ error: { code: 'ADMIN_OPERATIONS_USERS_FAILED', message }, legacyError: message });
    }
  });
  app.get('/api/admin/operations/users/:id', authMiddleware, requireAdmin(), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    if (authUserOf(req)?.adminRoleTemplate === 'CONTENT_ADMIN') return res.json({ user: { id: u.id, username: u.username } });
    const cp = companions.find(c => c.userId === u.id);
    const ordersAsBuyer = orders.filter(o => o.userId === u.id).map(enrichOrder);
    const ordersAsCompanion = cp ? orders.filter(o => o.companionId === cp.id).map(enrichOrder) : [];
    const txs = walletTransactions.filter(t => t.userId === u.id).slice(0, 200);
    const recharges = rechargeOrders.filter(r => r.userId === u.id).slice(0, 150);
    const wallet = getWallet(u.id);
    res.json({
      user: publicUserFields(u),
      wallet,
      diamondWallet: diamondWallets[u.id] || { userId: u.id, balance: 0, lastUpdated: Date.now() },
      lifetimeRechargeUsd: lifetimeRechargeUsdForUser(u.id),
      companion: cp || null,
      ordersAsBuyer,
      ordersAsCompanion,
      transactions: txs,
      recharges
    });
  });
  app.post('/api/admin/operations/users/:id/wallet-adjust', authMiddleware, requireAdmin('RECHARGE_MANUAL'), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    if (u.deletion) return sendError(res, 409, 'DELETION_FUNDS_FROZEN', 'Account deletion freezes funds');
    // Deltas must be whole numbers sent as JSON numbers: Number('abc') is NaN, and
    // NaN slips past the `next < 0` balance guard and would be persisted.
    const body = parseAdminBody(adminBodies.walletAdjust, req, res, sendError, 'ADMIN_REASON_INVALID', 'reason must be text of at most 500 characters');
    if (!body) return;
    const wholeDelta = (value: unknown) => (value === undefined ? 0 : Number.isSafeInteger(value) ? value as number : null);
    const coinDelta = wholeDelta(body.coinDelta);
    const diamondDelta = wholeDelta(body.diamondDelta);
    if (coinDelta === null || diamondDelta === null) {
      return sendError(res, 400, 'ADMIN_WALLET_DELTA_INVALID', 'coinDelta and diamondDelta must be whole numbers');
    }
    const reason = (body.reason ?? '').trim();
    if (!reason) return sendError(res, 400, 'ADMIN_REASON_REQUIRED', 'reason required');
    if (coinDelta === 0 && diamondDelta === 0) return sendError(res, 400, 'ADMIN_WALLET_DELTA_REQUIRED', 'coinDelta or diamondDelta required');
    // Check both balances before touching either, so a failed diamond change
    // cannot leave a coin change already applied.
    if (coinDelta < 0 && getWallet(u.id).balance + coinDelta < 0) return sendError(res, 400, 'WALLET_ADJUST_FAILED', '金币余额不足');
    if (diamondDelta < 0 && (diamondWallets[u.id]?.balance ?? 0) + diamondDelta < 0) return sendError(res, 400, 'WALLET_ADJUST_FAILED', '钻石余额不足');
    const actorId = (req as any).authUserId;
    ledger.recordAdminAdjust({ userId: u.id, coinDelta, diamondDelta, reason, actorId }, {
      beforePersist: () => appendAuditLog(actorId, 'USER_WALLET_ADJUST', 'user', u.id, { coinDelta, diamondDelta, reason }),
    });
    res.json({ ok: true, wallet: getWallet(u.id), diamondWallet: diamondWallets[u.id] || { userId: u.id, balance: 0, lastUpdated: Date.now() } });
  });
  app.post('/api/admin/operations/users/:id/voucher', authMiddleware, requireAdmin('RECHARGE_MANUAL'), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    if (u.deletion) return sendError(res, 409, 'DELETION_FUNDS_FROZEN', 'Account deletion freezes funds');
    const body = parseAdminBody(adminBodies.voucher, req, res, sendError, 'ADMIN_VOUCHER_COINS_INVALID', 'coins must be a whole number from 1 to 1,000,000');
    if (!body) return;
    const coins = body.coins;
    const code = body.code || 'MANUAL';
    const actorId = (req as any).authUserId;
    ledger.recordRewardGrant({ userId: u.id, amount: coins, rewardId: crypto.randomUUID(), actorId,
      description: `[代金券] ${code}`, sourceType: 'VOUCHER' }, {
      beforePersist: () => appendAuditLog(actorId, 'USER_VOUCHER_GRANT', 'user', u.id, { coins, code }),
    });
    res.json({ ok: true, wallet: getWallet(u.id) });
  });
  app.post('/api/admin/operations/users/:id/account-status', authMiddleware, requireAdmin('RISK_REVIEW'), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    if (u.role === 'ADMIN') return sendError(res, 400, 'ADMIN_ACCOUNT_STATUS_FORBIDDEN', 'Cannot change admin account here');
    if (u.deletion) return sendError(res, 409, 'DELETION_ACCOUNT_LOCKED', 'Cannot modify account status during or after deletion');
    const body = parseAdminBody(adminBodies.accountStatus, req, res, sendError, 'ADMIN_ACCOUNT_STATUS_INVALID', 'Invalid accountStatus or banModules');
    if (!body) return;
    // Reopening an account must not revive pre-restriction access, refresh or legacy sessions.
    if ((u.accountStatus ?? 'ACTIVE') !== body.accountStatus) {
      u.authVersion = (u.authVersion ?? 0) + 1;
      for (const [token, session] of Object.entries(ctx.sessions)) {
        if (session.userId === u.id) delete ctx.sessions[token];
      }
    }
    u.accountStatus = body.accountStatus;
    if (body.banModules) u.banModules = body.banModules;
    appendAuditLog((req as any).authUserId, 'USER_ACCOUNT_STATUS', 'user', u.id, {
      accountStatus: u.accountStatus,
      banModules: u.banModules
    });
    persistState();
    res.json(publicUserFields(u));
  });
  app.post('/api/admin/operations/users/:id/profile', authMiddleware, requireAdmin('RISK_REVIEW'), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    if (u.role === 'ADMIN') return sendError(res, 400, 'ADMIN_PROFILE_EDIT_FORBIDDEN', 'Cannot edit admin profile here');
    if (u.deletion) return sendError(res, 409, 'DELETION_ACCOUNT_LOCKED', 'Cannot modify profile during or after deletion');
    const body = parseAdminBody(adminBodies.profile, req, res, sendError, 'ADMIN_PROFILE_INVALID', 'Invalid profile fields');
    if (!body) return;
    const { username, gender, phone, country } = body;
    if (u.birthDate && gender !== undefined && gender !== u.gender) {
      return sendError(res, 409, 'USER_GENDER_LOCKED', 'Confirmed gender cannot be changed');
    }
    if (username !== undefined) {
      if (users.some(x => x.id !== u.id && x.username === username)) {
        return sendError(res, 409, 'ADMIN_USERNAME_TAKEN', 'Username taken');
      }
      u.username = username;
    }
    if (gender !== undefined) u.gender = gender;
    if (phone !== undefined) u.phone = phone;
    if (country !== undefined) u.country = country;
    appendAuditLog((req as any).authUserId, 'USER_PROFILE_UPDATE', 'user', u.id, { username: u.username, gender: u.gender });
    persistState();
    res.json(publicUserFields(u));
  });
  app.get('/api/admin/operations/withdrawals', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const status = String(req.query.status || '');
    const now = Date.now();
    const scoped = withdrawalRequests.filter(w => adminRegionMatches(req, ctx.getUserById(w.userId)?.region));
    const exposure = refundExposure(ctx);
    const alerts = new Map(scoped.filter(w => w.status === 'IN_TRANSIT').map(w => [w.id, payoutAlerts(ctx, w, now, exposure)]));
    const warnings = [...alerts.values()];
    const filtered = scoped.filter(w => !status || w.status === status);
    const sorted = sortByKey(filtered, 'createdAt', 'desc');
    const enriched = sorted.map(w => ({
      ...masked(w), ...alerts.get(w.id),
      username: users.find(u => u.id === w.userId)?.username
    }));
    res.json({ ...cursorPaginate(enriched, req.query.page, req.query.pageSize, req.query.cursor),
      overdueCount: warnings.filter(a => a.overdue).length, manualReviewCount: warnings.filter(a => a.manualReview).length });
  });
  app.post('/api/admin/operations/withdrawals/:id/review', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const w = withdrawalRequests.find(x => x.id === req.params.id);
    if (!w) return sendError(res, 404, 'WITHDRAWAL_NOT_FOUND', 'Withdrawal not found');
    if (w.status !== 'PENDING') return sendError(res, 400, 'WITHDRAWAL_NOT_PENDING', 'Not pending');
    const body = parseAdminBody(adminBodies.withdrawalReview, req, res, sendError, 'WITHDRAWAL_DECISION_REQUIRED', 'decision APPROVE|REJECT required; note at most 1000 characters');
    if (!body) return;
    const decision = body.decision;
    const note = body.note?.trim() ?? '';
    if (w.userId === (req as express.Request & { authUserId: string }).authUserId) return sendError(res, 403, 'WITHDRAWAL_SELF_REVIEW', 'Self review forbidden');
    if (decision === 'APPROVE') {
      const account = snapshot(w);
      if (!account) return sendError(res, 409, 'PAYOUT_ACCOUNT_REQUIRED', 'Reject and request a new application');
      if (!enabled(account)) return sendError(res, 409, 'PAYOUT_METHOD_DISABLED', 'Method unavailable');
    }
    if (decision === 'APPROVE' && ctx.getBanError(ctx.getUserById(w.userId), 'WITHDRAW')) {
      return sendError(res, 403, 'DIAMOND_ACTION_BLOCKED', 'Approval unavailable');
    }
    if (decision === 'APPROVE' && ledger.readUserAccounts(w.userId).recoverableDebt > 0) {
      return sendError(res, 409, 'WALLET_DEBT_BLOCKED', 'Repay refund debt before approval');
    }
    if (decision === 'REJECT' && !note) return sendError(res, 422, 'WITHDRAWAL_REASON_REQUIRED', 'Rejection reason required');
    const history = ctx.ledgerState.assetLedgerEntries?.filter(entry => entry.userId === w.userId &&
      entry.referenceType === 'WITHDRAWAL' && entry.referenceId === w.id) ?? [];
    if (ctx.walletTransactions.some(t => t.type === 'WITHDRAW' && t.referenceId === w.id) ||
        history.some(entry => entry.category === 'WITHDRAW_SETTLE' || entry.category === 'WITHDRAW_RELEASE')) {
      return sendError(res, 409, 'WITHDRAWAL_ALREADY_PROCESSED', 'Withdrawal already processed');
    }
    const fromFrozen = history.some(entry => entry.category === 'WITHDRAW_HOLD');
    if (w.rules && !fromFrozen) return sendError(res, 409, 'WITHDRAWAL_HOLD_MISSING', 'Missing withdrawal hold');
    if (decision === 'APPROVE' && !fromFrozen) {
      const bal = diamondWallets[w.userId]?.balance ?? 0;
      if (bal < w.diamondAmount) return sendError(res, 400, 'WALLET_INSUFFICIENT_DIAMONDS', 'Insufficient diamond balance');
    }
    const actorId = (req as any).authUserId;
    const before = { ...w };
    const beforePersist = () => {
      w.status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      w.reviewedAt = Date.now();
      w.reviewedBy = actorId;
      w.adminNote = note;
      appendAuditLog(actorId, `WITHDRAW_${decision}`, 'withdrawal', w.id, { status: w.status, note });
    };
    const rollbackExternal = () => { withdrawalRequests[withdrawalRequests.indexOf(w)] = before; };
    const details = { userId: w.userId, withdrawalId: w.id, actorId };
    if (decision === 'APPROVE' && !fromFrozen) {
      // Legacy pending requests have no submission hold. Keep the original quote and freeze once.
      ledger.recordWithdrawalHold({ ...details, diamondAmount: w.diamondAmount }, { beforePersist, rollbackExternal });
    } else if (decision === 'REJECT' && fromFrozen) {
      ledger.recordWithdrawalRelease(details, { beforePersist, rollbackExternal });
    } else {
      const auditCount = ctx.auditLogs.length;
      try { beforePersist(); persistState(); }
      catch (error) {
        rollbackExternal();
        ctx.auditLogs.splice(0, ctx.auditLogs.length - auditCount);
        throw error;
      }
    }
    res.json(masked(w));
  });
  const reqUserId = (req: express.Request) => (req as express.Request & { authUserId: string }).authUserId;
  const auditTargetTypeFor = (targetType: 'COMMUNITY_POST' | 'COMMUNITY_COMMENT') =>
    targetType === 'COMMUNITY_POST' ? 'community_post' as const : 'community_comment' as const;
  /** Notifies the author in the notification center; deleted accounts are not notified. */
  const notifyAuthor = (
    target: { id: string; userId: string; accountDeletedAt?: number },
    targetType: 'COMMUNITY_POST' | 'COMMUNITY_COMMENT',
    postId: string,
    kind: ContentNotificationKind,
    now: number,
    reasonCode?: ModerationTakedownReasonCode,
  ) => target.accountDeletedAt
    ? () => {}
    : pushContentNotification(ctx.systemNotifications, { recipientId: target.userId, kind, targetType, targetId: target.id, postId, reasonCode }, now);

  const approvePendingAppealForTarget = (
    targetType: 'COMMUNITY_POST' | 'COMMUNITY_COMMENT',
    targetId: string,
    adminId: string,
    now: number,
    note?: string,
  ) => {
    const pending = moderationAppeals.find(
      item => item.targetType === targetType && item.targetId === targetId && item.status === 'PENDING',
    );
    if (!pending) return null;
    const prev = { status: pending.status, reviewedAt: pending.reviewedAt, reviewedBy: pending.reviewedBy, reviewNote: pending.reviewNote };
    pending.status = 'APPROVED';
    pending.reviewedAt = now;
    pending.reviewedBy = adminId;
    if (note) pending.reviewNote = note;
    return {
      appeal: pending,
      rollback: () => {
        pending.status = prev.status;
        pending.reviewedAt = prev.reviewedAt;
        pending.reviewedBy = prev.reviewedBy;
        pending.reviewNote = prev.reviewNote;
      },
    };
  };

  registerAdminModerationContent(app, ctx);

  app.get('/api/admin/operations/reports', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const status = String(req.query.status || '');
    const filtered = moderationReports.filter(r => (!status || r.status === status) && adminRegionMatches(req, ctx.getUserById(r.reporterUserId)?.region));
    const sorted = sortByKey(filtered, 'createdAt', 'desc');
    const enriched = sorted.map(r => {
      const target = r.targetType === 'COMMUNITY_POST' || r.targetType === 'COMMUNITY_COMMENT'
        ? findModerationTarget(communityPosts, r.targetType, r.targetId, r.targetPostId)
        : null;
      const targetEntity = target ? (target.kind === 'COMMUNITY_POST' ? target.post : target.comment) : null;
      return {
        ...reportView(req, r),
        reporterUsername: users.find(u => u.id === r.reporterUserId)?.username,
        ...(r.targetType === 'COMMUNITY_POST' || r.targetType === 'COMMUNITY_COMMENT'
          ? {
              targetModerationStatus: !targetEntity ? 'MISSING'
                : targetEntity.deletedAt ? 'DELETED'
                : isContentTakenDown(targetEntity) ? 'TAKEN_DOWN'
                : 'ACTIVE',
              targetAccountDeleted: Boolean(targetEntity?.accountDeletedAt),
            }
          : {}),
      };
    });
    res.set('Cache-Control', 'private, no-store').json(cursorPaginate(enriched, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.get('/api/admin/operations/reports/:reportId/attachments/:attachmentId', authMiddleware, requireAdmin('REVIEW_MODERATE'), async (req, res) => {
    const r = moderationReports.find(x => x.id === req.params.reportId);
    if (!r || !adminRegionMatches(req, ctx.getUserById(r.reporterUserId)?.region)) {
      return sendError(res, 404, 'REPORT_NOT_FOUND', 'Report not found');
    }
    await serveReportAttachment(r, req.params.attachmentId, sendError, res);
  });

  app.post('/api/admin/operations/reports/:id/resolve', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const r = moderationReports.find(x => x.id === req.params.id);
    if (!r) return sendError(res, 404, 'REPORT_NOT_FOUND', 'Report not found');
    const body = parseAdminBody(adminBodies.reportResolve, req, res, sendError, 'REPORT_STATUS_INVALID', 'status RESOLVED|DISMISSED required; note at most 1000 characters');
    if (!body) return;
    const action = body.action ?? 'NONE';
    if (body.status === 'DISMISSED' && action === 'TAKEDOWN') {
      return sendError(res, 400, 'REPORT_ACTION_INVALID', 'Dismissed reports cannot take down content');
    }
    const adminId = reqUserId(req);
    const now = Date.now();
    const rollbacks: Array<() => void> = [];
    const auditBefore = auditLogs.length;

    if (action === 'TAKEDOWN' || action === 'RESTORE') {
      if (r.targetType !== 'COMMUNITY_POST' && r.targetType !== 'COMMUNITY_COMMENT') {
        return sendError(res, 400, 'REPORT_TARGET_NOT_MODERATION_CONTENT', 'Takedown and restore only apply to community posts and comments');
      }
      const found = findModerationTarget(communityPosts, r.targetType, r.targetId, r.targetPostId);
      const target = found ? (found.kind === 'COMMUNITY_POST' ? found.post : found.comment) : null;
      if (!found || !target || target.deletedAt) {
        return sendError(res, 404, 'MODERATION_TARGET_NOT_FOUND', 'Target content not found');
      }
      const prevModeration = target.moderation ? { ...target.moderation } : undefined;
      rollbacks.push(() => { target.moderation = prevModeration; });

      if (action === 'TAKEDOWN') {
        const reasonCode = body.reasonCode ?? deriveTakedownReasonCode(r.reason);
        const supportNote = body.supportNote?.trim() || body.note?.trim() || undefined;
        applyContentTakedown(target, { reasonCode, supportNote, adminId, now, reportId: r.id });
        rollbacks.push(notifyAuthor(target, r.targetType, found.post.id, 'CONTENT_REMOVED', now, reasonCode));
        appendAuditLog(adminId, 'CONTENT_TAKEDOWN', auditTargetTypeFor(r.targetType), target.id, {
          reportId: r.id,
          postId: found.post.id,
          authorUserId: target.userId,
          reasonCode,
          ...(supportNote ? { supportNote } : {}),
        });
      } else {
        if (!isContentTakenDown(target)) {
          return sendError(res, 409, 'CONTENT_NOT_TAKEN_DOWN', 'Target content is not currently taken down');
        }
        const approved = approvePendingAppealForTarget(r.targetType, target.id, adminId, now, body.note?.trim());
        if (approved) rollbacks.push(approved.rollback);
        applyContentRestore(target, { adminId, now, latestAppealId: approved?.appeal.id });
        if (approved) rollbacks.push(notifyAuthor(target, r.targetType, found.post.id, 'APPEAL_APPROVED', now));
        appendAuditLog(adminId, 'CONTENT_RESTORE', auditTargetTypeFor(r.targetType), target.id, {
          reportId: r.id,
          postId: found.post.id,
          authorUserId: target.userId,
          note: body.note ?? '',
          ...(approved ? { appealId: approved.appeal.id } : {}),
        });
      }
    }

    const prevReport = {
      status: r.status,
      resolutionNote: r.resolutionNote,
      actionTaken: r.actionTaken,
      resolvedBy: r.resolvedBy,
      resolvedAt: r.resolvedAt,
    };
    r.status = body.status;
    r.resolutionNote = body.note ?? '';
    r.actionTaken = action;
    r.resolvedBy = adminId;
    r.resolvedAt = now;
    try {
      appendAuditLog(adminId, 'REPORT_RESOLVE', 'report', r.id, { status: r.status, action, note: r.resolutionNote });
      persistState();
    } catch (error) {
      r.status = prevReport.status;
      r.resolutionNote = prevReport.resolutionNote;
      r.actionTaken = prevReport.actionTaken;
      r.resolvedBy = prevReport.resolvedBy;
      r.resolvedAt = prevReport.resolvedAt;
      for (const undo of rollbacks.reverse()) undo();
      if (auditLogs.length > auditBefore) auditLogs.splice(0, auditLogs.length - auditBefore);
      throw error;
    }
    res.set('Cache-Control', 'private, no-store').json(reportView(req, r));
  });

  const handleDirectTakedown = (
    targetType: 'COMMUNITY_POST' | 'COMMUNITY_COMMENT',
    req: express.Request,
    res: express.Response,
  ) => {
    const body = parseAdminBody(adminBodies.contentTakedown, req, res, sendError, 'MODERATION_REASON_INVALID', 'Provide a valid reasonCode (SPAM|NSFW|HARASSMENT|SCAM|COPYRIGHT|OTHER) and optional supportNote');
    if (!body) return;
    const targetId = targetType === 'COMMUNITY_POST' ? req.params.id : req.params.commentId;
    const postId = targetType === 'COMMUNITY_POST' ? req.params.id : req.params.postId;
    const found = findModerationTarget(communityPosts, targetType, targetId, postId);
    const target = found ? (found.kind === 'COMMUNITY_POST' ? found.post : found.comment) : null;
    if (!found || !target || target.deletedAt) {
      return sendError(res, 404, 'MODERATION_TARGET_NOT_FOUND', 'Target content not found');
    }
    const adminId = reqUserId(req);
    const now = Date.now();
    const prevModeration = target.moderation ? { ...target.moderation } : undefined;
    const auditBefore = auditLogs.length;
    const supportNote = body.supportNote?.trim() || undefined;
    const moderation = applyContentTakedown(target, {
      reasonCode: body.reasonCode,
      supportNote,
      adminId,
      now,
      reportId: body.reportId,
    });
    const undoNotification = notifyAuthor(target, targetType, found.post.id, 'CONTENT_REMOVED', now, body.reasonCode);
    try {
      appendAuditLog(adminId, 'CONTENT_TAKEDOWN', auditTargetTypeFor(targetType), target.id, {
        postId: found.post.id,
        authorUserId: target.userId,
        reasonCode: body.reasonCode,
        ...(supportNote ? { supportNote } : {}),
        ...(body.reportId ? { reportId: body.reportId } : {}),
      });
      persistState();
    } catch (error) {
      target.moderation = prevModeration;
      undoNotification();
      if (auditLogs.length > auditBefore) auditLogs.splice(0, auditLogs.length - auditBefore);
      throw error;
    }
    res.set('Cache-Control', 'private, no-store').json({
      targetType,
      targetId: target.id,
      postId: found.post.id,
      moderation,
      accountDeleted: Boolean(target.accountDeletedAt),
    });
  };

  const handleDirectRestore = (
    targetType: 'COMMUNITY_POST' | 'COMMUNITY_COMMENT',
    req: express.Request,
    res: express.Response,
  ) => {
    const body = parseAdminBody(adminBodies.contentRestore, req, res, sendError, 'MODERATION_NOTE_INVALID', 'note at most 1000 characters');
    if (!body) return;
    const targetId = targetType === 'COMMUNITY_POST' ? req.params.id : req.params.commentId;
    const postId = targetType === 'COMMUNITY_POST' ? req.params.id : req.params.postId;
    const found = findModerationTarget(communityPosts, targetType, targetId, postId);
    const target = found ? (found.kind === 'COMMUNITY_POST' ? found.post : found.comment) : null;
    if (!found || !target || target.deletedAt) {
      return sendError(res, 404, 'MODERATION_TARGET_NOT_FOUND', 'Target content not found');
    }
    if (!isContentTakenDown(target)) {
      return sendError(res, 409, 'CONTENT_NOT_TAKEN_DOWN', 'Target content is not currently taken down');
    }
    const adminId = reqUserId(req);
    const now = Date.now();
    const prevModeration = target.moderation ? { ...target.moderation } : undefined;
    const approved = approvePendingAppealForTarget(targetType, target.id, adminId, now, body.note?.trim());
    const auditBefore = auditLogs.length;
    const moderation = applyContentRestore(target, { adminId, now, latestAppealId: approved?.appeal.id });
    const undoNotification = approved ? notifyAuthor(target, targetType, found.post.id, 'APPEAL_APPROVED', now) : () => {};
    try {
      appendAuditLog(adminId, 'CONTENT_RESTORE', auditTargetTypeFor(targetType), target.id, {
        postId: found.post.id,
        authorUserId: target.userId,
        note: body.note ?? '',
        ...(approved ? { appealId: approved.appeal.id } : {}),
      });
      persistState();
    } catch (error) {
      target.moderation = prevModeration;
      approved?.rollback();
      undoNotification();
      if (auditLogs.length > auditBefore) auditLogs.splice(0, auditLogs.length - auditBefore);
      throw error;
    }
    res.set('Cache-Control', 'private, no-store').json({
      targetType,
      targetId: target.id,
      postId: found.post.id,
      moderation,
      accountDeleted: Boolean(target.accountDeletedAt),
      ...(approved ? { resolvedAppealId: approved.appeal.id } : {}),
    });
  };

  app.post('/api/admin/moderation/posts/:id/takedown', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    handleDirectTakedown('COMMUNITY_POST', req, res);
  });
  app.post('/api/admin/moderation/posts/:id/restore', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    handleDirectRestore('COMMUNITY_POST', req, res);
  });
  app.post('/api/admin/moderation/posts/:postId/comments/:commentId/takedown', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    handleDirectTakedown('COMMUNITY_COMMENT', req, res);
  });
  app.post('/api/admin/moderation/posts/:postId/comments/:commentId/restore', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    handleDirectRestore('COMMUNITY_COMMENT', req, res);
  });

  app.get('/api/admin/moderation/appeals', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const status = String(req.query.status || '');
    const targetType = String(req.query.targetType || '');
    const filtered = moderationAppeals.filter(item =>
      (!status || item.status === status) &&
      (!targetType || item.targetType === targetType) &&
      adminRegionMatches(req, ctx.getUserById(item.authorUserId)?.region));
    const sortDir = parseSortDir(req.query.sortDir);
    const sorted = sortByKey(filtered, 'createdAt', sortDir);
    const enriched = sorted.map(item => {
      const found = findModerationTarget(communityPosts, item.targetType, item.targetId, item.postId);
      const target = found ? (found.kind === 'COMMUNITY_POST' ? found.post : found.comment) : null;
      return {
        ...appealView(item),
        authorUsername: users.find(u => u.id === item.authorUserId)?.username,
        takedownReasonCode: target?.moderation?.reasonCode ?? 'OTHER',
        takedownSupportNote: target?.moderation?.supportNote ?? target?.moderation?.reason,
        targetModerationStatus: !target ? 'MISSING'
          : target.deletedAt ? 'DELETED'
          : isContentTakenDown(target) ? 'TAKEN_DOWN'
          : 'ACTIVE',
        targetAccountDeleted: Boolean(target?.accountDeletedAt),
      };
    });
    res.set('Cache-Control', 'private, no-store').json(cursorPaginate(enriched, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.post('/api/admin/moderation/appeals/:id/decision', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const appeal = moderationAppeals.find(item => item.id === req.params.id);
    if (!appeal) return sendError(res, 404, 'APPEAL_NOT_FOUND', 'Appeal not found');
    if (appeal.status !== 'PENDING') return sendError(res, 409, 'APPEAL_NOT_PENDING', 'Appeal has already been reviewed');
    const body = parseAdminBody(adminBodies.appealDecision, req, res, sendError, 'APPEAL_DECISION_INVALID', 'decision APPROVE_RESTORE|REJECT required; note at most 1000 characters');
    if (!body) return;
    const adminId = reqUserId(req);
    const now = Date.now();
    const note = body.note?.trim() ?? '';
    const found = findModerationTarget(communityPosts, appeal.targetType, appeal.targetId, appeal.postId);
    const target = found ? (found.kind === 'COMMUNITY_POST' ? found.post : found.comment) : null;
    if (
      body.decision === 'APPROVE_RESTORE' &&
      (!found || !target || target.deletedAt || target.accountDeletedAt || ctx.getUserById(appeal.authorUserId)?.deletion?.anonymizedAt)
    ) {
      return sendError(res, 409, 'MODERATION_TARGET_UNAVAILABLE', 'Target content is no longer available to restore');
    }
    const prevAppeal = {
      status: appeal.status,
      reviewedAt: appeal.reviewedAt,
      reviewedBy: appeal.reviewedBy,
      reviewNote: appeal.reviewNote,
    };
    const prevModeration = target?.moderation ? { ...target.moderation } : undefined;
    const auditBefore = auditLogs.length;

    appeal.status = body.decision === 'APPROVE_RESTORE' ? 'APPROVED' : 'REJECTED';
    appeal.reviewedAt = now;
    appeal.reviewedBy = adminId;
    if (note) appeal.reviewNote = note;
    const undoNotification = target && found
      ? notifyAuthor(target, appeal.targetType, found.post.id, appeal.status === 'APPROVED' ? 'APPEAL_APPROVED' : 'APPEAL_REJECTED', now)
      : () => {};

    try {
      if (body.decision === 'APPROVE_RESTORE' && target && found) {
        applyContentRestore(target, { adminId, now, latestAppealId: appeal.id });
        appendAuditLog(adminId, 'APPEAL_APPROVE_RESTORE', 'appeal', appeal.id, {
          contentTargetType: appeal.targetType,
          contentTargetId: appeal.targetId,
          postId: appeal.postId,
          authorUserId: appeal.authorUserId,
          note,
        });
        appendAuditLog(adminId, 'CONTENT_RESTORE', auditTargetTypeFor(appeal.targetType), target.id, {
          appealId: appeal.id,
          postId: found.post.id,
          authorUserId: target.userId,
          note,
        });
      } else {
        appendAuditLog(adminId, 'APPEAL_REJECT', 'appeal', appeal.id, {
          contentTargetType: appeal.targetType,
          contentTargetId: appeal.targetId,
          postId: appeal.postId,
          authorUserId: appeal.authorUserId,
          note,
        });
      }
      persistState();
    } catch (error) {
      appeal.status = prevAppeal.status;
      appeal.reviewedAt = prevAppeal.reviewedAt;
      appeal.reviewedBy = prevAppeal.reviewedBy;
      appeal.reviewNote = prevAppeal.reviewNote;
      if (target) target.moderation = prevModeration;
      undoNotification();
      if (auditLogs.length > auditBefore) auditLogs.splice(0, auditLogs.length - auditBefore);
      throw error;
    }
    res.set('Cache-Control', 'private, no-store').json({
      appeal: appealView(appeal),
      moderation: target?.moderation ?? null,
      accountDeleted: Boolean(target?.accountDeletedAt),
    });
  });
}
