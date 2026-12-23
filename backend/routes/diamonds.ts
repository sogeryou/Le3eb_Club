import { createHash } from 'node:crypto';
import type express from 'express';
import { z } from 'zod';
import type { AppContext } from '../app/context.js';
import type { WithdrawalRequest } from '../domain/types.js';
import { computeWithdraw, exchangeQuote } from '../policy/money.js';
import { DiamondRules, diamondRules, moneyConfig, withDiamondRules, type MoneyConfig } from '../policy/moneyConfig.js';

const actor = (req: express.Request) => (req as express.Request & { authUserId: string }).authUserId;
const settings = z.object({
  expectedVersion: z.number().int().nonnegative().safe(),
  reason: z.string().trim().min(1).max(500),
  rules: DiamondRules.partial().strict(),
}).strict();
const amount = z.object({ diamondAmount: z.number().int().positive().safe(), policyId: z.string().optional() }).strict();
const withdrawal = amount.extend({ channel: z.literal('manual').default('manual') });
const key = z.string().regex(/^[A-Za-z0-9_.:-]{8,128}$/);
export function rollingWithdrawalCount(rows: Pick<WithdrawalRequest, 'userId' | 'createdAt' | 'status'>[], userId: string, now: number) {
  return rows.filter(w => w.userId === userId && w.createdAt > now - 7 * 86400000 &&
    w.status !== 'REJECTED' && w.status !== 'CANCELLED').length;
}

export function registerDiamondRoutes(app: express.Application, ctx: AppContext, pricing: (req: express.Request) => MoneyConfig) {
  const { authMiddleware: auth, sendError, diamondPolicies, withdrawalRequests, ledger } = ctx;
  // A restored snapshot need not retain insertion order. Reject invalid or ambiguous policy history.
  diamondPolicies.sort((a, b) => b.version - a.version);
  diamondPolicies.forEach((row, index) => {
    if (row.version !== diamondPolicies.length - index || row.id !== 'diamond-policy-' + row.version ||
        Object.keys(row.rules).length !== Object.keys(DiamondRules.shape).length) throw Error('DIAMOND_POLICY_INVALID');
    withDiamondRules(moneyConfig, DiamondRules.strict().parse(row.rules));
  });
  const configPath = '/api/admin/finance/diamond-policy';
  const superOnly: express.RequestHandler = (req, res, next) => {
    if (ctx.getUserById(actor(req))?.adminRoleTemplate !== 'SUPER_ADMIN') {
      return void sendError(res, 403, 'ADMIN_SUPER_ADMIN_ONLY', 'Super admin required');
    }
    next();
  };
  const current = () => ({ version: diamondPolicies[0]?.version ?? 0, rules: diamondPolicies[0]?.rules ?? diamondRules(moneyConfig) });
  app.get(configPath, auth, ctx.requireAdmin(), superOnly, (_req, res) => {
    res.set('Cache-Control', 'private, no-store').json(current());
  });
  app.patch(configPath, auth, ctx.requireAdmin(), superOnly, (req, res) => {
    const parsed = settings.safeParse(req.body);
    if (!parsed.success || !Object.keys(parsed.data.rules).length) return sendError(res, 422, 'DIAMOND_POLICY_INVALID', 'Invalid settings');
    const before = current();
    if (parsed.data.expectedVersion !== before.version) return sendError(res, 409, 'DIAMOND_POLICY_CONFLICT', 'Refresh settings');
    const rules = { ...before.rules, ...parsed.data.rules };
    try { withDiamondRules(moneyConfig, rules); }
    catch { return sendError(res, 422, 'DIAMOND_POLICY_INVALID', 'Incompatible limits or step'); }
    const version = before.version + 1;
    const row = { id: 'diamond-policy-' + version, version, rules, actorId: actor(req), createdAt: Date.now() };
    const count = ctx.auditLogs.length;
    diamondPolicies.unshift(row);
    try {
      ctx.appendAuditLog(row.actorId, 'DIAMOND_POLICY_UPDATE', 'finance', row.id,
        { before, after: current(), reason: parsed.data.reason });
      ctx.persistState();
    } catch (error) {
      diamondPolicies.shift();
      ctx.auditLogs.splice(0, ctx.auditLogs.length - count);
      throw error;
    }
    res.json(current());
  });

  // No banking integration. Check eligibility immediately before an operator pays
  // externally. A receipt records a completed transfer, never authorizes a new one.
  const payout = (record: boolean): express.RequestHandler => (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const actorId = actor(req);
    const row = withdrawalRequests.find(w => w.id === req.params.id);
    if (!row) return sendError(res, 404, 'WITHDRAWAL_NOT_FOUND', 'Withdrawal not found');
    if (row.userId === actorId) return sendError(res, 403, 'WITHDRAWAL_SELF_PAYMENT', 'Self payment forbidden');
    const now = Date.now();
    const receipt = record ? z.object({
      orderRef: z.string().trim().regex(/^[A-Za-z0-9_.:-]{1,128}$/),
      paidAt: z.number().int().safe().positive().max(now),
    }).strict().safeParse(req.body) : undefined;
    if (receipt && !receipt.success) return sendError(res, 422, 'WITHDRAWAL_RECEIPT_REQUIRED', 'Provide transfer reference and payment time');
    const proof = receipt?.data;
    if (row.status === 'PAID' && proof && row.orderRef === proof.orderRef && row.paidAt === proof.paidAt) return res.json(row);
    if (row.status !== 'APPROVED' || !row.reviewedAt || !row.reviewedBy || row.reviewedBy === row.userId) {
      return sendError(res, 409, 'WITHDRAWAL_NOT_APPROVED', 'An approved unpaid withdrawal is required');
    }
    if (proof && proof.paidAt < row.reviewedAt) return sendError(res, 422, 'WITHDRAWAL_RECEIPT_INVALID', 'Payment predates approval');
    if (proof && withdrawalRequests.some(w => w.id !== row.id && w.orderRef === proof.orderRef)) {
      return sendError(res, 409, 'WITHDRAWAL_REFERENCE_USED', 'Transfer reference already recorded');
    }
    const entries = ctx.ledgerState.assetLedgerEntries?.filter(e => e.referenceType === 'WITHDRAWAL' && e.referenceId === row.id) ?? [];
    const holds = entries.filter(e => e.category === 'WITHDRAW_HOLD');
    if (holds.length !== 1 || holds[0].userId !== row.userId || holds[0].deltas.DIAMOND_FROZEN !== row.diamondAmount ||
        entries.some(e => e.category === 'WITHDRAW_SETTLE' || e.category === 'WITHDRAW_RELEASE') ||
        ctx.walletTransactions.some(t => t.type === 'WITHDRAW' && t.referenceId === row.id)) {
      return sendError(res, 409, 'WITHDRAWAL_RECONCILIATION_REQUIRED', 'Verify historical settlement before proceeding');
    }
    const debt = ledger.readUserAccounts(row.userId).recoverableDebt;
    if (!proof) {
      if (debt > 0) return sendError(res, 409, 'WALLET_DEBT_BLOCKED', 'Repay refund debt before payment');
      if (ctx.getBanError(ctx.getUserById(row.userId), 'WITHDRAW')) {
        return sendError(res, 403, 'DIAMOND_ACTION_BLOCKED', 'Payment unavailable');
      }
      const count = ctx.auditLogs.length;
      try {
        ctx.appendAuditLog(actorId, 'WITHDRAW_PAYOUT_CHECK', 'withdrawal', row.id, { payoutUsd: row.payoutUsd });
        ctx.persistState();
      } catch (error) {
        ctx.auditLogs.splice(0, ctx.auditLogs.length - count);
        throw error;
      }
      return res.json({ id: row.id, payoutUsd: row.payoutUsd, checkedAt: now, manualOnly: true });
    }
    const before = { ...row };
    ledger.recordWithdrawalSettle({ userId: row.userId, withdrawalId: row.id, actorId, diamondAmount: row.diamondAmount,
      fromFrozen: true, timestamp: now, description: 'Manual withdrawal paid' }, {
      beforePersist() {
        Object.assign(row, proof, { status: 'PAID', paidBy: actorId });
        ctx.appendAuditLog(actorId, 'WITHDRAW_PAID', 'withdrawal', row.id,
          { ...proof, payoutUsd: row.payoutUsd, diamondAmount: row.diamondAmount, recoverableDebt: debt });
      },
      rollbackExternal() { withdrawalRequests[withdrawalRequests.indexOf(row)] = before; },
    });
    res.json(row);
  };
  const operations = '/api/admin/operations/withdrawals/:id';
  app.post(operations + '/payout-check', auth, ctx.requireAdmin(), superOnly, payout(false));
  app.post(operations + '/mark-paid', auth, ctx.requireAdmin(), superOnly, payout(true));

  const submit = (withdraw: boolean): express.RequestHandler => (req, res) => {
    const userId = actor(req);
    const user = ctx.getUserById(userId);
    if (!user || user.deletion || user.deletionReview || ctx.getBanError(user, 'WITHDRAW')) {
      return sendError(res, 403, 'DIAMOND_ACTION_BLOCKED', 'Diamond operation unavailable');
    }
    const requestKey = key.safeParse(req.get('Idempotency-Key'));
    if (!requestKey.success) return sendError(res, 422, 'IDEMPOTENCY_KEY_REQUIRED', 'Provide an Idempotency-Key');
    const parsed = (withdraw ? withdrawal : amount).safeParse(req.body);
    if (!parsed.success) return sendError(res, 422, 'DIAMOND_REQUEST_INVALID', 'Invalid diamond request');
    const { diamondAmount, policyId } = parsed.data;
    const id = (withdraw ? 'wd_' : 'ex_') + createHash('sha256').update(JSON.stringify([userId, requestKey.data])).digest('hex');
    const conflict = () => sendError(res, 409, 'IDEMPOTENCY_CONFLICT', 'Key reused for a different request');
    const prior = withdrawalRequests.find(w => w.id === id && w.userId === userId);
    if (prior) return prior.diamondAmount === diamondAmount ? res.json(prior) : conflict();
    if (!withdraw) {
      const receipt = ledger.readExchange(userId, id);
      if (receipt) return receipt.diamonds === diamondAmount ? res.json(receipt) : conflict();
    }
    const config = pricing(req);
    if (policyId !== undefined && policyId !== config.policyId) return sendError(res, 409, 'DIAMOND_POLICY_CONFLICT', 'Refresh quote');
    const now = Date.now();
    const funds = ledger.readUserAccounts(userId);
    const insufficient = () => sendError(res, 409, 'WALLET_INSUFFICIENT_DIAMONDS', 'Insufficient available diamonds');
    if (!withdraw) {
      let coins: number;
      try { coins = exchangeQuote(diamondAmount, config); }
      catch { return sendError(res, 422, 'EXCHANGE_AMOUNT_INVALID', 'Exchange must yield a positive safe integer'); }
      if (funds.diamondAvailable < diamondAmount) return insufficient();
      if (!Number.isSafeInteger(funds.availableCoins + coins)) return sendError(res, 422, 'EXCHANGE_AMOUNT_INVALID', 'Balance overflow');
      return res.status(201).json(ledger.recordExchange({ userId, exchangeId: id, diamonds: diamondAmount, coins, policyId: config.policyId }));
    }
    if (funds.recoverableDebt > 0) return sendError(res, 409, 'WALLET_DEBT_BLOCKED', 'Repay refund debt before withdrawal');
    const quote = computeWithdraw(diamondAmount, config);
    if (quote.reason) return sendError(res, 422, quote.reason, 'Invalid withdrawal amount');
    const used = rollingWithdrawalCount(withdrawalRequests, userId, now);
    if (used >= config.withdrawWeeklyLimit) return sendError(res, 409, 'WITHDRAWAL_WEEKLY_LIMIT', 'Rolling seven-day limit reached');
    if (funds.diamondAvailable < diamondAmount) return insufficient();
    const row: WithdrawalRequest = { id, userId, diamondAmount, channel: 'manual', status: 'PENDING', createdAt: now,
      feeUsd: quote.feeUsd, payoutUsd: quote.payoutUsd, rules: diamondRules(config), policyId: config.policyId };
    ledger.recordWithdrawalHold({ userId, withdrawalId: id, diamondAmount, timestamp: now }, {
      beforePersist() {
        withdrawalRequests.unshift(row);
        ctx.appendAuditLog(userId, 'WITHDRAW_SUBMIT', 'withdrawal', id, { diamondAmount, payoutUsd: row.payoutUsd, policyId: row.policyId });
      },
      rollbackExternal() { if (withdrawalRequests[0] === row) withdrawalRequests.shift(); },
    });
    res.status(201).json(row);
  };
  app.post('/api/wallet/exchange', auth, submit(false));
  app.get('/api/wallet/withdraw-requests', auth, (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const query = z.object({
      limit: z.string().regex(/^[1-9]\d?$/).or(z.literal('100')).default('20').transform(Number),
      cursor: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    }).strict().safeParse(req.query);
    const invalid = () => sendError(res, 400, 'WITHDRAWAL_PAGE_INVALID', 'Invalid limit or cursor');
    if (!query.success) return invalid();
    const { limit, cursor } = query.data;
    const userId = actor(req);
    const rows = withdrawalRequests.filter(w => w.userId === userId)
      .sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const cursorFor = (w: WithdrawalRequest) => createHash('sha256')
      .update(JSON.stringify([userId, w.createdAt, w.id])).digest('hex');
    const start = cursor ? rows.findIndex(w => cursorFor(w) === cursor) + 1 : 0;
    if (cursor && !start) return invalid();
    const page = rows.slice(start, start + limit);
    const items = page.map(w => ({
      id: w.id, diamondAmount: w.diamondAmount, payoutUsd: w.payoutUsd, feeUsd: w.feeUsd,
      status: w.status, createdAt: w.createdAt, reviewedAt: w.reviewedAt,
      cancelledAt: w.cancelledAt, paidAt: w.paidAt,
      // Legacy free-form notes predate the required user-facing rejection reason.
      adminNote: w.status === 'REJECTED' && w.rules ? w.adminNote : undefined,
    }));
    res.json({ items, nextCursor: start + limit < rows.length ? cursorFor(page[page.length - 1]) : null });
  });
  app.post('/api/wallet/withdraw-requests', auth, submit(true));
  app.post('/api/wallet/withdraw-requests/:id/cancel', auth, (req, res) => {
    const userId = actor(req);
    const row = withdrawalRequests.find(w => w.id === req.params.id && w.userId === userId);
    if (!row) return sendError(res, 404, 'WITHDRAWAL_NOT_FOUND', 'Withdrawal not found');
    if (row.status === 'CANCELLED') return res.json(row);
    if (row.status !== 'PENDING' || !row.rules) return sendError(res, 409, 'WITHDRAWAL_NOT_PENDING', 'Cannot cancel');
    const before = { ...row };
    ledger.recordWithdrawalRelease({ userId, withdrawalId: row.id, actorId: userId }, {
      beforePersist() {
        row.status = 'CANCELLED';
        row.cancelledAt = Date.now();
        ctx.appendAuditLog(userId, 'WITHDRAW_CANCEL', 'withdrawal', row.id, { diamondAmount: row.diamondAmount });
      },
      rollbackExternal() { withdrawalRequests[withdrawalRequests.indexOf(row)] = before; },
    });
    res.json(row);
  });
}
