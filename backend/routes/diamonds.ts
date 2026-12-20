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
