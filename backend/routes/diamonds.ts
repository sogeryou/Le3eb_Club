import { incomeBlocked } from '../domain/refundIncome.js';
import { registerPayoutAccounts } from './payoutAccounts.js';
import { accountSchema, binding, enabled, seal, snapshot } from '../domain/payoutAccount.js';
import { registerManualPayout } from './manualPayout.js';
import { withdrawalView } from '../domain/manualPayout.js';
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
const withdrawal = amount.extend({ channel: z.literal('manual').default('manual'), account: accountSchema,
  confirmed: z.literal(true), remember: z.boolean().default(false) });
const key = z.string().regex(/^[A-Za-z0-9_.:-]{8,128}$/);
export function rollingWithdrawalCount(rows: Pick<WithdrawalRequest, 'userId' | 'createdAt' | 'status'>[], userId: string, now: number) {
  return rows.filter(w => w.userId === userId && w.createdAt > now - 7 * 86400000 &&
    w.status !== 'REJECTED' && w.status !== 'CANCELLED' && w.status !== 'FAILED_NOT_SENT' && w.status !== 'FAILED_RETURNED').length;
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

  registerManualPayout(app, ctx, superOnly);
  registerPayoutAccounts(app, ctx);

  const submit = (withdraw: boolean): express.RequestHandler => (req, res) => {
    const userId = actor(req);
    const user = ctx.getUserById(userId);
    if (!user || user.deletion || user.deletionReview || ctx.getBanError(user, 'WITHDRAW')) {
      return sendError(res, 403, 'DIAMOND_ACTION_BLOCKED', 'Diamond operation unavailable');
    }
    const requestKey = key.safeParse(req.get('Idempotency-Key'));
    if (!requestKey.success) return sendError(res, 422, 'IDEMPOTENCY_KEY_REQUIRED', 'Provide an Idempotency-Key');
    const request = withdraw ? withdrawal.safeParse(req.body) : undefined;
    if (request && !request.success) return sendError(res, 422, 'PAYOUT_ACCOUNT_INVALID', 'Check and confirm the payout account');
    const payout = request?.data;
    const parsed = request ?? amount.safeParse(req.body);
    if (!parsed.success) return sendError(res, 422, 'DIAMOND_REQUEST_INVALID', 'Invalid diamond request');
    const { diamondAmount, policyId } = parsed.data;
    const id = (withdraw ? 'wd_' : 'ex_') + createHash('sha256').update(JSON.stringify([userId, requestKey.data])).digest('hex');
    const conflict = () => sendError(res, 409, 'IDEMPOTENCY_CONFLICT', 'Key reused for a different request');
    const prior = withdrawalRequests.find(w => w.id === id && w.userId === userId);
    if (prior) return prior.diamondAmount === diamondAmount && JSON.stringify(snapshot(prior)) === JSON.stringify(payout?.account)
      ? res.json(withdrawalView(prior)) : conflict();
    if (!withdraw) {
      const receipt = ledger.readExchange(userId, id);
      if (receipt) return receipt.diamonds === diamondAmount ? res.json(receipt) : conflict();
    }
    const config = pricing(req);
    if (policyId !== undefined && policyId !== config.policyId) return sendError(res, 409, 'DIAMOND_POLICY_CONFLICT', 'Refresh quote');
    const now = Date.now();
    if (incomeBlocked(ctx.ledgerState, userId)) return sendError(res, 409, 'REFUND_INCOME_REVIEW', 'Income review required');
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
    if (!payout || !enabled(payout.account)) return sendError(res, 409, 'PAYOUT_METHOD_DISABLED', 'Method unavailable');
    const saved = ctx.savedPayoutAccounts;
    const index = saved.findIndex(a => a.userId === userId);
    const previous = saved[index];
    const serialized = JSON.stringify(payout.account);
    let accountSnapshot: string, envelope: string | undefined;
    try {
      accountSnapshot = seal(serialized, binding({ id, userId }));
      if (payout.remember) envelope = seal(serialized, 'saved:' + userId);
    } catch { return sendError(res, 503, 'PAYOUT_KEYS_UNAVAILABLE', 'Account storage unavailable'); }
    const row: WithdrawalRequest = { id, userId, accountSnapshot, diamondAmount, channel: 'manual', status: 'PENDING', createdAt: now,
      feeUsd: quote.feeUsd, payoutUsd: quote.payoutUsd, rules: diamondRules(config), policyId: config.policyId };
    ledger.recordWithdrawalHold({ userId, withdrawalId: id, diamondAmount, timestamp: now }, {
      beforePersist() {
        withdrawalRequests.unshift(row);
        if (envelope) saved[index < 0 ? saved.length : index] = { id: userId, userId, envelope };
        ctx.appendAuditLog(userId, 'WITHDRAW_SUBMIT', 'withdrawal', id, { diamondAmount, payoutUsd: row.payoutUsd, policyId: row.policyId });
      },
      rollbackExternal() {
        if (withdrawalRequests[0] === row) withdrawalRequests.shift();
        if (envelope && previous) saved[index] = previous;
        else if (envelope && saved.at(-1)?.userId === userId) saved.pop();
      },
    });
    res.status(201).json(withdrawalView(row));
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
    const items = page.map(withdrawalView);
    res.json({ items, nextCursor: start + limit < rows.length ? cursorFor(page[page.length - 1]) : null });
  });
  app.post('/api/wallet/withdraw-requests', auth, submit(true));
  app.post('/api/wallet/withdraw-requests/:id/cancel', auth, (req, res) => {
    const userId = actor(req);
    const row = withdrawalRequests.find(w => w.id === req.params.id && w.userId === userId);
    if (!row) return sendError(res, 404, 'WITHDRAWAL_NOT_FOUND', 'Withdrawal not found');
    if (row.status === 'CANCELLED') return res.json(withdrawalView(row));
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
    res.json(withdrawalView(row));
  });
}
