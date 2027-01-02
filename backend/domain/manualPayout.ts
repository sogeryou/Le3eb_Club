import { refundIncome } from './refundIncome.js';
import { snapshot } from './payoutAccount.js';
import { createHash } from 'node:crypto';
import type { AppContext } from '../app/context.js';
import type { WithdrawalRequest } from './types.js';

export const payoutFingerprint = (ref: string) => createHash('sha256').update(ref.trim()).digest('hex');

// Follow refunded purchase lots through order/gift earnings to held diamonds.
// Alerts are derived, so repeated reads never create notices or release money.
export function refundExposure(ctx: AppContext) {
  const { assetLedgerEntries = [], assetLots = [], assetAllocationEdges = [] } = ctx.ledgerState;
  const purchases = new Set<string>();
  const users = new Map<string, number>();
  for (const e of assetLedgerEntries) {
    if (e.category !== 'REFUND_CLAWBACK' && e.category !== 'STORE_REFUND_NOTICE') continue;
    purchases.add(e.referenceId);
    users.set(e.userId, Math.max(users.get(e.userId) ?? 0, e.timestamp));
  }
  for (const log of ctx.auditLogs ?? []) {
    if (log.action === 'REFUND_REVIEW_REQUIRED') purchases.add(log.targetId);
  }
  const sources = new Set(assetLots.filter(l => l.sourceType === 'RECHARGE' && purchases.has(l.sourceRefId)).map(l => l.id));
  const earnings = new Set<string>();
  for (const e of assetAllocationEdges) {
    if (e.edgeType === 'MINT_DIAMOND' && e.toLotId && sources.has(e.fromLotId)) earnings.add(e.toLotId);
  }
  const linked = new Set(assetAllocationEdges.filter(e => e.edgeType === 'WITHDRAW_HOLD' && earnings.has(e.fromLotId)).map(e => e.targetId));
  return { users, linked, blocked: new Set(refundIncome(ctx.ledgerState).map(r => r.lot.userId)) };
}

export function payoutAlerts(ctx: AppContext, w: WithdrawalRequest, now: number, exposure?: ReturnType<typeof refundExposure>): { overdue?: boolean; manualReview?: boolean; refundIncomeReview?: boolean } {
  const { users, linked, blocked } = exposure ?? refundExposure(ctx);
  const warning = blocked.has(w.userId) ? { refundIncomeReview: true, manualReview: true } : {};
  if (w.status !== 'IN_TRANSIT') return w.status === 'PENDING' || w.status === 'APPROVED' ? warning : {};
  const overdue = w.sentAt !== undefined && now - w.sentAt > 10 * 86400000;

  const manualReview = !w.sentAt || ctx.getBanError(ctx.getUserById(w.userId), 'WITHDRAW') !== null ||
    ctx.ledger.readUserAccounts(w.userId).recoverableDebt > 0 || linked.has(w.id) || (users.get(w.userId) ?? 0) >= w.sentAt;
  return { overdue, manualReview, ...warning };
}

// Never rely on the aggregate frozen wallet to authorize a particular withdrawal.
export function hasOpenHold(ctx: AppContext, row: WithdrawalRequest) {
  const entries = ctx.ledgerState.assetLedgerEntries?.filter(e => e.referenceType === 'WITHDRAWAL' && e.referenceId === row.id) ?? [];
  const holds = entries.filter(e => e.category === 'WITHDRAW_HOLD');
  const allocations = ctx.ledgerState.assetAllocationEdges?.filter(e => e.targetType === 'WITHDRAWAL' && e.targetId === row.id) ?? [];
  return holds.length === 1 && holds[0].userId === row.userId && holds[0].deltas.DIAMOND_FROZEN === row.diamondAmount &&
    allocations.every(e => e.edgeType === 'WITHDRAW_HOLD' && e.ledgerEntryId === holds[0].id) &&
    allocations.reduce((sum, e) => sum + e.amount, 0) === row.diamondAmount &&
    !entries.some(e => e.category === 'WITHDRAW_SETTLE' || e.category === 'WITHDRAW_RELEASE') &&
    !ctx.walletTransactions.some(t => t.type === 'WITHDRAW' && t.referenceId === row.id);
}

export function withdrawalView(w: WithdrawalRequest) {
  const account = snapshot(w);
  return {
    payoutMethod: account?.method, checkEmail: w.status === 'IN_TRANSIT' && account?.method === 'WISE' || undefined,
    id: w.id, diamondAmount: w.diamondAmount, payoutUsd: w.payoutUsd, feeUsd: w.feeUsd,
    status: w.status, createdAt: w.createdAt, reviewedAt: w.reviewedAt, sentAt: w.sentAt,
    failedAt: w.failedAt, cancelledAt: w.cancelledAt, paidAt: w.paidAt,
    adminNote: (w.status === 'REJECTED' && w.rules) || w.status === 'FAILED_NOT_SENT' || w.status === 'FAILED_RETURNED'
      ? w.adminNote : undefined,
  };
}
