import { createHash } from 'node:crypto';
import type { RechargeOrder } from '../../shared/types.js';
import { createAssetLedgerService, type LedgerStateSlice } from './assetLedger.js';
import { appendLifecycleAudit } from './lifecycleAudit.js';
import { refundConversion } from './refundConversion.js';

export type ExecutedStoreRefund = { transactionId: string; channel: 'GOOGLE_PAY' | 'APPLE_PAY'; eventId: string; executed: true; fullRefund: true };

export function recordStoreRefund(state: LedgerStateSlice, persist: () => void, actor: string, input: ExecutedStoreRefund, now = Date.now()) {
  if (input.executed !== true || input.fullRefund !== true) throw Error('STORE_REFUND_EXECUTION_REQUIRED');
  const matches = state.rechargeOrders.filter(row => row.transactionId === input.transactionId && ['SUCCESS', 'REFUNDED'].includes(row.status));
  if (matches.length > 1) throw Error('STORE_REFUND_LEGACY_RECONCILIATION_REQUIRED');
  const order = matches[0];
  if (!order) throw Error('STORE_REFUND_ORDER_NOT_FOUND');
  if (order.paymentMethod !== input.channel) throw Error('STORE_REFUND_CHANNEL_MISMATCH');
  return recoverPurchase(state, persist, actor, order, now, input);
}

// Both entry points commit the receipt, order, audit and ledger in the same single-writer boundary.
export function recoverPurchase(state: LedgerStateSlice, persist: () => void, actor: string, order: RechargeOrder,
  now: number, store?: ExecutedStoreRefund) {
  if (!state.rechargeOrders.includes(order)) throw Error('STORE_REFUND_ORDER_NOT_FOUND');
  const prior = state.assetLedgerEntries?.find(e => e.category === 'REFUND_CLAWBACK' && e.referenceId === order.id);
  const review = state.auditLogs.find(a => a.action === 'REFUND_REVIEW_REQUIRED' && a.targetId === order.id);
  const previous = order.storeRefundEvents?.[0]?.ledgerId ?? prior?.id ?? review?.id;
  const repeated = { balanceEffect: 'NONE', alreadyRecorded: true, reviewRequired: !prior };
  if (store) {
    const owner = state.rechargeOrders.find(row => row.storeRefundEvents?.some(e => e.channel === store.channel && e.eventId === store.eventId));
    if (owner && owner !== order) throw Error('STORE_REFUND_EVENT_CONFLICT');
    if (owner) return { ...repeated, ledgerId: previous };
  }
  if (!previous && (order.status !== 'SUCCESS' ||
      state.walletTransactions.some(t => t.referenceId === order.id && (t.type === 'REFUND' || t.type === 'STORE_REFUND')) ||
      state.assetLedgerEntries?.some(e => e.category === 'STORE_REFUND_NOTICE' && e.referenceId === order.id))) {
    throw Error('STORE_REFUND_LEGACY_RECONCILIATION_REQUIRED');
  }

  const index = state.rechargeOrders.indexOf(order);
  const auditCount = state.auditLogs.length;
  const commit = (ledgerId: string) => {
    state.rechargeOrders[index] = { ...order, status: 'REFUNDED', ...(store ? { storeRefundEvents: [
      ...(order.storeRefundEvents ?? []), { channel: store.channel, eventId: store.eventId, ledgerId, recordedAt: now },
    ] } : {}) };
    if (store) appendLifecycleAudit(state, actor, 'STORE_REFUND_EVENT_RECORDED', 'recharge', order.id,
      { channel: store.channel, eventHash: createHash('sha256').update(store.eventId).digest('hex'), ledgerId }, now);
  };
  const rollbackExternal = () => { state.rechargeOrders[index] = order; };
  const conversion = previous ? undefined : refundConversion(state, order, now);
  if (!conversion) {
    // Never upgrade a historical notice into a debit on delivery of another event.
    try {
      if (!previous) appendLifecycleAudit(state, actor, 'REFUND_REVIEW_REQUIRED', 'recharge', order.id,
        { source: store ? 'STORE' : 'CHARGEBACK', reason: 'UNVERIFIABLE_CREDIT_OR_TRANSFER_HISTORY' }, now);
      const ledgerId = previous ?? state.auditLogs[0].id;
      commit(ledgerId);
      persist();
      return { ...repeated, alreadyRecorded: Boolean(previous), ledgerId };
    } catch (error) {
      rollbackExternal();
      state.auditLogs.splice(0, state.auditLogs.length - auditCount);
      throw error;
    }
  }
  const ledger = createAssetLedgerService(state, persist);
  const result = ledger.recordRefundClawback({
    userId: order.userId, rechargeOrderId: order.id, amount: conversion.amount, actorId: actor, timestamp: now,
    recovery: store ? 'STORE' : 'CHARGEBACK', description: store ? 'Full store refund' : 'Full chargeback',
  }, {
    beforePersist() {
      const entry = state.assetLedgerEntries!.find(e => e.category === 'REFUND_CLAWBACK' && e.referenceId === order.id)!;
      commit(entry.id);
    },
    rollbackExternal,
  });
  return { ledgerId: result.entry.id, balanceEffect: 'POSTED', alreadyRecorded: false, reviewRequired: false,
    recoveryCoins: conversion.amount, reclaimed: result.reclaimed, debtCreated: result.debtCreated };
}
