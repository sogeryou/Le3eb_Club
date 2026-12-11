import { coinSplit, purchasedDebt } from "../domain/coinBuckets.js";
import { adminRegionMatches } from "../domain/regionScope.js";
import type express from 'express';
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
    persistState,
    authMiddleware,
    requireAdmin,
    sendError,
    getWallet,
    lifetimeRechargeUsdForUser,
    adjustCoinsDelta,
    adjustDiamondDelta,
    appendAuditLog,
  } = ctx;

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
      const q = String(req.query.q || '').toLowerCase();
      const status = String(req.query.status || '');
      const filtered = users.filter(u => {
        const st = u.accountStatus || 'ACTIVE';
        const matchQ =
          !q ||
          u.id.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q);
        const matchStatus = !status || st === status;
        return matchQ && matchStatus && adminRegionMatches(req, u.region);
      });
      const sortDir = parseSortDir(req.query.sortDir);
      const sorted = sortByKey(filtered, 'createdAt', sortDir);
      const pageItems = sorted.map(u => {
        const split = coinSplit(ctx.wallets[u.id]);
        return {
          ...publicUserFields(u),
          coins: getWallet(u.id).balance,
          purchasedCoins: split.purchased,
          giftedCoins: split.gifted,
          purchasedDebt: purchasedDebt(split),
          diamonds: diamondWallets?.[u.id]?.balance ?? 0,
          lifetimeRechargeUsd: lifetimeRechargeUsdForUser(u.id),
          isCompanion: !!companions.find(c => c.userId === u.id && c.status === 'APPROVED')
        };
      });
      res.json(cursorPaginate(pageItems, req.query.page, req.query.pageSize, req.query.cursor));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[admin/operations/users]', err);
      res.status(500).json({ error: { code: 'ADMIN_OPERATIONS_USERS_FAILED', message }, legacyError: message });
    }
  });
  app.get('/api/admin/operations/users/:id', authMiddleware, requireAdmin(), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    const cp = companions.find(c => c.userId === u.id);
    const ordersAsBuyer = orders.filter(o => o.userId === u.id).map(enrichOrder);
    const ordersAsCompanion = cp ? orders.filter(o => o.companionId === cp.id).map(enrichOrder) : [];
    const txs = walletTransactions.filter(t => t.userId === u.id).slice(0, 200);
    const recharges = rechargeOrders.filter(r => r.userId === u.id).slice(0, 150);
    const wallet = getWallet(u.id);
    const split = coinSplit(wallet);
    res.json({
      user: publicUserFields(u),
      wallet: { ...wallet, purchasedBalance: split.purchased, giftedBalance: split.gifted, purchasedDebt: purchasedDebt(split) },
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
    if (coinDelta !== 0) {
      const r = adjustCoinsDelta(u.id, coinDelta, `adm_${Date.now()}`, `[后台调账] ${reason}`, body.coinBucket ?? 'GIFTED');
      if (r.ok === false) return sendError(res, 400, 'WALLET_ADJUST_FAILED', r.error);
    }
    if (diamondDelta !== 0) {
      const r = adjustDiamondDelta(u.id, diamondDelta, `adm_d_${Date.now()}`, `[后台调账-钻石] ${reason}`);
      if (r.ok === false) return sendError(res, 400, 'WALLET_ADJUST_FAILED', r.error);
    }
    appendAuditLog((req as any).authUserId, 'USER_WALLET_ADJUST', 'user', u.id, { coinDelta, diamondDelta, reason, coinBucket: body.coinBucket ?? 'GIFTED' });
    persistState();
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
    const ref = `voucher_${Date.now()}`;
    const r = adjustCoinsDelta(u.id, coins, ref, `[代金券] ${code}`);
    if (r.ok === false) return sendError(res, 400, 'ADMIN_VOUCHER_GRANT_FAILED', r.error);
    appendAuditLog((req as any).authUserId, 'USER_VOUCHER_GRANT', 'user', u.id, { coins, code });
    persistState();
    res.json({ ok: true, wallet: getWallet(u.id) });
  });
  app.post('/api/admin/operations/users/:id/account-status', authMiddleware, requireAdmin('RISK_REVIEW'), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    if (u.role === 'ADMIN') return sendError(res, 400, 'ADMIN_ACCOUNT_STATUS_FORBIDDEN', 'Cannot change admin account here');
    if (u.deletion) return sendError(res, 409, 'DELETION_ACCOUNT_LOCKED', 'Cannot modify account status during or after deletion');
    const body = parseAdminBody(adminBodies.accountStatus, req, res, sendError, 'ADMIN_ACCOUNT_STATUS_INVALID', 'Invalid accountStatus or banModules');
    if (!body) return;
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
    const filtered = withdrawalRequests.filter(w => (!status || w.status === status) && adminRegionMatches(req, ctx.getUserById(w.userId)?.region));
    const sorted = sortByKey(filtered, 'createdAt', 'desc');
    const enriched = sorted.map(w => ({
      ...w,
      username: users.find(u => u.id === w.userId)?.username
    }));
    res.json(cursorPaginate(enriched, req.query.page, req.query.pageSize, req.query.cursor));
  });
  app.post('/api/admin/operations/withdrawals/:id/review', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const w = withdrawalRequests.find(x => x.id === req.params.id);
    if (!w) return sendError(res, 404, 'WITHDRAWAL_NOT_FOUND', 'Withdrawal not found');
    if (w.status !== 'PENDING') return sendError(res, 400, 'WITHDRAWAL_NOT_PENDING', 'Not pending');
    const body = parseAdminBody(adminBodies.withdrawalReview, req, res, sendError, 'WITHDRAWAL_DECISION_REQUIRED', 'decision APPROVE|REJECT required; note at most 1000 characters');
    if (!body) return;
    const decision = body.decision;
    const note = body.note ?? '';
    if (decision === 'APPROVE') {
      const bal = diamondWallets[w.userId]?.balance ?? 0;
      if (bal < w.diamondAmount) return sendError(res, 400, 'WALLET_INSUFFICIENT_DIAMONDS', 'Insufficient diamond balance');
      const r = adjustDiamondDelta(w.userId, -w.diamondAmount, w.id, `提现通过 ${w.id}`);
      if (r.ok === false) return sendError(res, 400, 'WITHDRAWAL_REVIEW_FAILED', r.error);
      w.status = 'APPROVED';
    } else {
      w.status = 'REJECTED';
    }
    w.reviewedAt = Date.now();
    w.reviewedBy = (req as any).authUserId;
    w.adminNote = note;
    appendAuditLog((req as any).authUserId, `WITHDRAW_${decision}`, 'withdrawal', w.id, { status: w.status, note });
    persistState();
    res.json(w);
  });
  app.get('/api/admin/operations/reports', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const status = String(req.query.status || '');
    const filtered = moderationReports.filter(r => (!status || r.status === status) && adminRegionMatches(req, ctx.getUserById(r.reporterUserId)?.region));
    const sorted = sortByKey(filtered, 'createdAt', 'desc');
    const enriched = sorted.map(r => ({
      ...r,
      reporterUsername: users.find(u => u.id === r.reporterUserId)?.username
    }));
    res.json(cursorPaginate(enriched, req.query.page, req.query.pageSize, req.query.cursor));
  });
  app.post('/api/admin/operations/reports/:id/resolve', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const r = moderationReports.find(x => x.id === req.params.id);
    if (!r) return sendError(res, 404, 'REPORT_NOT_FOUND', 'Report not found');
    const body = parseAdminBody(adminBodies.reportResolve, req, res, sendError, 'REPORT_STATUS_INVALID', 'status RESOLVED|DISMISSED required; note at most 1000 characters');
    if (!body) return;
    r.status = body.status;
    r.resolutionNote = body.note ?? '';
    appendAuditLog((req as any).authUserId, 'REPORT_RESOLVE', 'report', r.id, { status: r.status });
    persistState();
    res.json(r);
  });
}
