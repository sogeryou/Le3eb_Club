import { refundIncome } from '../domain/refundIncome.js';
import { randomUUID, createHash } from 'node:crypto';
import type express from 'express';
import { z } from 'zod';
import type { AppContext } from '../app/context.js';
import { adminRegionMatches, authUserOf } from '../domain/regionScope.js';
import type { UserEntity } from '../domain/types.js';

type Review = AppContext['financeReviews'][number];
type Input = Pick<Review, 'kind' | 'incomeLotId' | 'purchaseId' | 'userId' | 'recipientId' | 'sourceId' | 'coinDelta' | 'diamondDelta' | 'reason'>;
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const reason = z.string().trim().min(1).max(500);
const refund = z.object({ kind: z.enum(['ORDER', 'GIFT']), sourceId: z.string().trim().min(1).max(128),
  coins: z.number().int().safe().positive(), reason }).strict();
const decision = z.object({ action: z.enum(['APPROVE','REJECT','WITHDRAW']), reason }).strict();
const active = (u?: UserEntity) => !!u && !u.deletion && (!u.accountStatus || u.accountStatus === 'ACTIVE');
const eligible = (u?: UserEntity) => active(u) && u?.role === 'ADMIN' &&
  (u.adminRoleTemplate === 'SUPER_ADMIN' || u.adminRoleTemplate === 'FINANCE_ADMIN') && u.permissions?.includes('RECHARGE_MANUAL');

function source(ctx: AppContext, kind: Review['kind'], id: string) {
  const order = kind === 'ORDER' ? ctx.orders.find(o => o.id === id && o.status === 'COMPLETED') : undefined;
  if (kind === 'ORDER' && !order) return;
  const entries = ctx.ledgerState.assetLedgerEntries?.filter(e => e.referenceId === id) ?? [];
  const payments = entries.filter(e => e.category === (order ? 'ORDER_PAY' : 'GIFT_SEND'));
  const pay = payments[0];
  const income = entries.filter(e => e.category === (order ? 'ORDER_INCOME' : 'GIFT_INCOME'));
  const earned = income[0];
  const buyer = order?.userId ?? pay?.userId ?? ctx.walletTransactions.find(t => t.referenceId === id && t.type === 'GIFT_PAY')?.userId;
  if (!buyer) return;
  const recipient = earned?.userId ?? ctx.companions.find(c => c.id === order?.companionId)?.userId;
  const paid = -(pay?.deltas.COIN_AVAILABLE ?? 0) - (pay?.deltas.COIN_FROZEN ?? 0);
  const diamonds = earned?.deltas.DIAMOND_AVAILABLE ?? 0;
  const lots = ctx.ledgerState.assetLots?.filter(l => l.originLedgerEntryId === earned?.id) ?? [];
  const lot = lots[0];
  const trusted = payments.length === 1 && pay.balanceEffect === 'POSTED' && earned?.balanceEffect === 'POSTED' && income.length === 1 && pay.txGroupId === earned.txGroupId &&
    pay.userId === buyer && earned.userId !== buyer && Number.isSafeInteger(paid) && paid > 0 &&
    Number.isSafeInteger(diamonds) && diamonds > 0 && lots.length === 1 && lot.userId === recipient &&
    lot.initialAmount === diamonds && lot.sourceRefId === id && lot.sourceType === earned.category &&
    (!order || (order.totalPrice === paid && order.settlementDone &&
      ctx.companions.find(c => c.id === order.companionId)?.userId === recipient));
  return { buyer, recipient, paid, diamonds, lot, trusted, started: order?.createdAt ?? pay?.timestamp };
}

function incomeCases(ctx: AppContext) {
  return refundIncome(ctx.ledgerState).map(({ lot, purchaseId, frozen, pending, uncertain, manual }) => ({
    purchaseId, incomeLotId: lot.id, sourceId: lot.sourceRefId, recipientId: lot.userId,
    userId: ctx.rechargeOrders.find(r => r.id === purchaseId)?.userId,
    frozen, pending, uncertain, manual, canRecover: !uncertain && !pending && frozen > 0,
  }));
}

function plan(ctx: AppContext, row: Input) {
  if (row.kind === 'INCOME_RELEASE' || row.kind === 'INCOME_RECOVER') {
    const item = incomeCases(ctx).find(c => c.purchaseId === row.purchaseId && c.incomeLotId === row.incomeLotId);
    const recover = row.kind === 'INCOME_RECOVER';
    if (!item || item.userId !== row.userId || item.recipientId !== row.recipientId || item.sourceId !== row.sourceId ||
      (recover && !item.canRecover) || row.diamondDelta !== (recover ? -item.frozen : item.frozen))
      return { hold: 'INCOME_UNAVAILABLE' };
    return { delta: recover ? item.frozen : 0 };
  }
  const buyer = ctx.getUserById(row.userId);
  const account = ctx.ledger.readUserAccounts(row.userId);
  if (!active(buyer)) return { hold: 'ACCOUNT_RESTRICTED' };
  if (!Number.isSafeInteger(account.availableCoins + row.coinDelta) || account.availableCoins + row.coinDelta < 0 ||
      !Number.isSafeInteger(account.diamondAvailable + row.diamondDelta) || account.diamondAvailable + row.diamondDelta < 0 ||
      (row.coinDelta < 0 && account.recoverableDebt > 0)) return { hold: 'BALANCE_CHANGED' };
  if (!row.sourceId) return {};
  const trade = source(ctx, row.kind, row.sourceId);
  if (!trade?.trusted || !trade.recipient || trade.buyer !== row.userId || trade.recipient !== row.recipientId) return { hold: 'SOURCE_UNVERIFIED' };
  const unresolved = ctx.financeReviews.slice().reverse().find(r => r.kind === row.kind && r.sourceId === row.sourceId && r.holdReason === 'SOURCE_UNVERIFIED');
  if (unresolved && !ctx.auditLogs.some(a => a.action === 'FINANCE_EVIDENCE' && a.targetId === unresolved.id))
    return { hold: 'SOURCE_UNVERIFIED' };
  const recipient = ctx.getUserById(trade.recipient);
  if (!active(recipient)) return { hold: 'ACCOUNT_RESTRICTED' };
  const moved = ctx.auditLogs.some(log => log.action === 'REGION_TRANSFER' && log.targetType === 'user' &&
    (log.targetId === trade.buyer || log.targetId === trade.recipient) && log.timestamp >= (trade.started ?? 0));
  if (moved || !buyer?.region || buyer.region !== recipient?.region) return { hold: 'REGION_REVIEW' };
  const past = ctx.financeReviews.filter(r => r.status === 'APPROVED' && r.kind === row.kind && r.sourceId === row.sourceId);
  const total = past.reduce((n, r) => n + r.coinDelta, row.coinDelta);
  if (!Number.isSafeInteger(total) || total > trade.paid) return { hold: 'REFUND_LIMIT' };
  if (past.some(r => r.userId !== row.userId || r.recipientId !== row.recipientId ||
    !Number.isSafeInteger(r.returnedDiamonds) || !Number.isSafeInteger(r.coinDelta) || r.coinDelta <= 0)) return { hold: 'SOURCE_UNVERIFIED' };
  const reversed = past.reduce((n, r) => n + (r.returnedDiamonds ?? 0), 0);
  if (reversed !== Number(BigInt(trade.diamonds) * BigInt(total - row.coinDelta) / BigInt(trade.paid))) return { hold: 'SOURCE_UNVERIFIED' };
  const delta = Number(BigInt(trade.diamonds) * BigInt(total) / BigInt(trade.paid)) - reversed;
  const lot = trade.lot;
  if (refundIncome(ctx.ledgerState).some(r => r.lot.id === lot.id)) return { hold: 'INCOME_UNAVAILABLE' };
  // Even a partial withdrawal, exchange or hold prevents use of unrelated earnings.
  if (delta < 0 || lot.remainingAmount !== trade.diamonds - reversed || lot.heldAmount ||
      ctx.ledger.readUserAccounts(trade.recipient).diamondAvailable < delta ||
      ctx.ledgerState.assetAllocationEdges?.some(e => e.fromLotId === lot.id && e.edgeType === 'WITHDRAW_SETTLE')) {
    return { hold: 'INCOME_UNAVAILABLE' };
  }
  const coupons = row.kind === 'ORDER' ? ctx.couponGrants.filter(c => c.orderId === row.sourceId) : [];
  if (coupons.length > 1 || coupons.some(c => c.userId !== row.userId || c.status !== 'USED')) return { hold: 'COUPON_REVIEW' };
  return { lotId: lot.id, delta, coupon: total === trade.paid ? coupons[0] : undefined };
}

export function registerFinanceReviews(app: express.Application, ctx: AppContext) {
  const { financeReviews: rows, authMiddleware, requireAdmin, sendError, appendAuditLog, ledger } = ctx;
  const guard = [authMiddleware, requireAdmin('RECHARGE_MANUAL')];
  const base = '/api/admin/finance/reviews';
  const scoped = (req: express.Request, r: Input) => adminRegionMatches(req, ctx.getUserById(r.userId)?.region);
  const involved = (r: Input, id: string) => [r.userId, r.recipientId].includes(id) ||
    !!r.recipientId && ctx.agencyState.agencyMemberships?.some(m => m.userId === r.recipientId &&
      ctx.agencyState.agencies?.some(a => a.id === m.agencyId && a.ownerId === id));
  function save(actor: string, next: Review, old?: Review, result?: ReturnType<typeof plan>) {
    const index = old ? rows.indexOf(old) : rows.length;
    const coupon = result?.coupon;
    const previous = coupon && { ...coupon };
    const count = ctx.auditLogs.length;
    const notices = ctx.systemNotifications.length;
    const hooks = {
      beforePersist() {
        rows[index] = next;
        if (next.status === 'APPROVED' && next.incomeLotId && next.recipientId) {
          ctx.systemNotifications.unshift({ id: randomUUID(), recipientId: next.recipientId,
            kind: next.kind === 'INCOME_RECOVER' ? 'INCOME_RECOVERED' : 'INCOME_RELEASED', timestamp: next.decidedAt! });
        }
        if (coupon) {
          coupon.status = coupon.expiresAt <= Date.now() ? 'EXPIRED' : 'ACTIVE';
          delete coupon.usedAt;
          delete coupon.orderId;
        }
        appendAuditLog(actor, old ? 'FINANCE_' + next.status : 'FINANCE_SUBMITTED', 'finance', next.id,
          { kind: next.kind, userId: next.userId, sourceId: next.sourceId, status: next.status,
            coinDelta: next.coinDelta, diamondDelta: next.diamondDelta, reversed: next.returnedDiamonds,
            reason: next.decisionReason ?? next.reason, hold: next.holdReason });
        if (next.status === 'APPROVED' && !next.sourceId) appendAuditLog(actor,
          next.kind === 'VOUCHER' ? 'USER_VOUCHER_GRANT' : 'USER_WALLET_ADJUST', 'user', next.userId, { reviewId: next.id });
      },
      rollbackExternal() {
        ctx.systemNotifications.splice(0, ctx.systemNotifications.length - notices);
        if (old) rows[index] = old;
        else rows.splice(index, 1);
        if (coupon && previous) Object.assign(coupon, previous);
        ctx.auditLogs.splice(0, ctx.auditLogs.length - count);
      },
    };
    if (next.status !== 'APPROVED') {
      try { hooks.beforePersist(); ctx.persistState(); }
      catch (e) { hooks.rollbackExternal(); throw e; }
    } else if (next.kind === 'INCOME_RELEASE' || next.kind === 'INCOME_RECOVER') {
      ledger.recordIncomeDecision({ id: next.id, lotId: next.incomeLotId!, purchaseId: next.purchaseId!,
        userId: next.recipientId!, amount: Math.abs(next.diamondDelta), recover: next.kind === 'INCOME_RECOVER',
        actorId: actor, timestamp: next.decidedAt! }, hooks);
    } else if (next.kind === 'ADJUST') {
      ledger.recordAdminAdjust({ userId: next.userId, referenceId: next.id, coinDelta: next.coinDelta,
        diamondDelta: next.diamondDelta, actorId: actor, reason: next.reason }, hooks);
    } else if (next.kind === 'VOUCHER') {
      ledger.recordRewardGrant({ userId: next.userId, amount: next.coinDelta, rewardId: next.id,
        sourceType: 'VOUCHER', actorId: actor, description: '[代金券] ' + next.reason }, hooks);
    } else {
      if (!result?.lotId || !next.recipientId || result.delta === undefined) throw Error('REFUND_SOURCE_UNAVAILABLE');
      ledger.recordTradeRefund({ id: next.id, buyer: next.userId, recipient: next.recipientId, lotId: result.lotId,
        actorId: actor, coins: next.coinDelta, diamonds: result.delta }, hooks);
    }
  }
  function submit(req: express.Request, res: express.Response, input: Input) {
    const actor = authUserOf(req)!;
    if (!eligible(actor)) return sendError(res, 403, 'REVIEW_FORBIDDEN', 'Permission denied');
    if (input.sourceId && involved(input, actor.id)) return sendError(res, 403, 'REVIEW_FORBIDDEN', 'Conflict of interest');
    if (!scoped(req, input)) return sendError(res, 404, 'SOURCE_NOT_FOUND', 'Source unavailable');
    const key = req.get('Idempotency-Key');
    if (!key || !/^[!-~]{1,160}$/.test(key)) return sendError(res, 400, 'REVIEW_KEY_REQUIRED', 'Request key required');
    const id = 'fr_' + hash([actor.id, key]);
    const signature = hash(input);
    const prior = rows.find(r => r.id === id);
    if (prior) return prior.signature === signature ? res.json(prior) : sendError(res, 409, 'IDEMPOTENCY_CONFLICT', 'Request key already used');
    const hold = plan(ctx, input).hold;
    if (hold === 'BALANCE_CHANGED' && !input.sourceId) return sendError(res, 400, 'WALLET_ADJUST_FAILED', 'Check amount and available balance');
    if (hold === 'REFUND_LIMIT') return sendError(res, 409, hold, 'Refund exceeds payment');
    const row: Review = { ...input, id, submittedBy: actor.id, signature, createdAt: Date.now(),
      status: hold ? 'VERIFY' : 'PENDING', holdReason: hold };
    save(actor.id, row);
    res.status(202).json({ ...row, needsSecondAdmin: row.status === 'PENDING' });
  }
  app.post(base + '/income', ...guard, (req, res) => {
    const actor = authUserOf(req)!;
    if (!eligible(actor)) return sendError(res, 403, 'REVIEW_FORBIDDEN', 'Permission denied');
    const body = z.object({ kind: z.enum(['INCOME_RELEASE','INCOME_RECOVER']), incomeLotId: z.string().min(1),
      purchaseId: z.string().min(1), reason }).strict().safeParse(req.body);
    if (!body.success) return sendError(res, 400, 'INCOME_INVALID', 'Check review details');
    const { kind, purchaseId, incomeLotId } = body.data;
    const prior = rows.find(r => r.id === 'fr_' + hash([actor.id, req.get('Idempotency-Key')]));
    if (prior) {
      if (!scoped(req, prior) || prior.kind !== kind || prior.purchaseId !== purchaseId ||
          prior.incomeLotId !== incomeLotId || prior.reason !== body.data.reason)
        return sendError(res, 409, 'IDEMPOTENCY_CONFLICT', 'Request key already used');
      return res.json(prior);
    }
    const item = incomeCases(ctx).find(c => c.purchaseId === purchaseId && c.incomeLotId === incomeLotId);
    if (!item?.userId || !adminRegionMatches(req, ctx.getUserById(item.userId)?.region))
      return sendError(res, 404, 'SOURCE_NOT_FOUND', 'Source unavailable');
    if ((kind === 'INCOME_RECOVER' && !item.canRecover) || rows.some(r => r.incomeLotId === incomeLotId &&
        r.purchaseId === purchaseId && r.status === 'PENDING'))
      return sendError(res, 409, 'INCOME_UNAVAILABLE', 'Refresh income review');
    return submit(req, res, { kind, purchaseId, incomeLotId, reason: body.data.reason, sourceId: item.sourceId, userId: item.userId,
      recipientId: item.recipientId, coinDelta: 0, diamondDelta: kind === 'INCOME_RECOVER' ? -item.frozen : item.frozen });
  });
  app.post(base + '/refunds', ...guard, (req, res) => {
    const body = refund.safeParse(req.body);
    if (!body.success) return sendError(res, 400, 'REFUND_INVALID', 'Check refund details');
    const { kind, sourceId, coins, reason } = body.data;
    const trade = source(ctx, kind, sourceId);
    if (!trade) return sendError(res, 404, 'SOURCE_NOT_FOUND', 'Source unavailable');
    return submit(req, res, { kind, sourceId, reason, userId: trade.buyer, recipientId: trade.recipient,
      coinDelta: coins, diamondDelta: 0 });
  });
  // A reference is evidence for reconciliation, never an override of the original ledger.
  app.post(base + '/:id/evidence', ...guard, (req, res) => {
    const actor = authUserOf(req)!;
    const row = rows.find(r => r.id === req.params.id && scoped(req, r));
    if (!row) return sendError(res, 404, 'REVIEW_NOT_FOUND', 'Review unavailable');
    if (!eligible(actor) || involved(row, actor.id)) return sendError(res, 403, 'REVIEW_FORBIDDEN', 'Conflict of interest');
    if (row.status !== 'VERIFY' || row.holdReason !== 'SOURCE_UNVERIFIED') return sendError(res, 409, 'REVIEW_CLOSED', 'Review unavailable');
    const proof = z.object({ reference: z.string().trim().regex(/^[A-Za-z0-9_.:-]{1,128}$/) }).strict().safeParse(req.body);
    if (!proof.success) return sendError(res, 400, 'EVIDENCE_INVALID', 'Provide a reconciliation reference');
    const reference = proof.data.reference;
    if (!ctx.auditLogs.some(a => a.action === 'FINANCE_EVIDENCE' && a.targetId === row.id && a.metadata?.reference === reference)) {
      const count = ctx.auditLogs.length;
      appendAuditLog(actor.id, 'FINANCE_EVIDENCE', 'finance', row.id, { reference });
      try { ctx.persistState(); } catch (e) { ctx.auditLogs.splice(0, ctx.auditLogs.length - count); throw e; }
    }
    res.json({ id: row.id, status: row.status, evidenceRecorded: true });
  });
  app.get(base, ...guard, (req, res) => {
    const actor = authUserOf(req)!;
    if (!eligible(actor)) return sendError(res, 403, 'REVIEW_FORBIDDEN', 'Permission denied');
    const cases = incomeCases(ctx).filter(c => c.userId && adminRegionMatches(req, ctx.getUserById(c.userId)?.region) &&
      !rows.some(r => r.incomeLotId === c.incomeLotId && r.purchaseId === c.purchaseId && r.status === 'PENDING'));
    res.json({ incomeCases: cases, items: rows.filter(r => scoped(req, r)).map(r => ({ ...r, needsSecondAdmin: r.status === 'PENDING',
      evidenceRecorded: r.holdReason === 'SOURCE_UNVERIFIED' && ctx.auditLogs.some(a => a.action === 'FINANCE_EVIDENCE' && a.targetId === r.id),
      canReject: actor.id !== r.submittedBy && !involved(r, actor.id),
      canApprove: r.status === 'PENDING' && actor.id !== r.submittedBy && !involved(r, actor.id) })) });
  });
  app.post(base + '/:id/decision', ...guard, (req, res) => {
    const actor = authUserOf(req)!;
    const row = rows.find(r => r.id === req.params.id && scoped(req, r));
    if (!row) return sendError(res, 404, 'REVIEW_NOT_FOUND', 'Review unavailable');
    const body = decision.safeParse(req.body);
    if (!body.success) return sendError(res, 400, 'DECISION_INVALID', 'Decision and reason required');
    const { action, reason } = body.data;
    if (!eligible(actor) || (action === 'WITHDRAW' ? actor.id !== row.submittedBy :
      actor.id === row.submittedBy || involved(row, actor.id))) return sendError(res, 403, 'REVIEW_FORBIDDEN', 'Separate reviewer required');
    const status = action === 'APPROVE' ? 'APPROVED' : action === 'REJECT' ? 'REJECTED' : 'WITHDRAWN';
    if (row.status === status && row.decidedBy === actor.id && row.decisionReason === reason) return res.json(row);
    if (row.status !== 'PENDING' && !(row.status === 'VERIFY' && action !== 'APPROVE')) {
      return sendError(res, 409, row.status === 'VERIFY' ? 'REVIEW_ON_HOLD' : 'REVIEW_CLOSED', 'Refresh review');
    }
    const result = action === 'APPROVE' ? plan(ctx, row) : undefined;
    const hold = result?.hold ?? (action === 'APPROVE' && (!eligible(ctx.getUserById(row.submittedBy)) || (row.sourceId && involved(row, row.submittedBy))) ? 'SUBMITTER_RESTRICTED' : undefined);
    const next: Review = { ...row, status: hold ? 'VERIFY' : status, holdReason: hold,
      decidedAt: Date.now(), decidedBy: actor.id, decisionReason: reason,
      returnedDiamonds: hold ? undefined : result?.delta, returnedCouponId: hold ? undefined : result?.coupon?.id };
    save(actor.id, next, row, hold ? undefined : result);
    if (hold) return sendError(res, 409, hold, 'Manual verification required');
    res.json(next);
  });
  return submit;
}
