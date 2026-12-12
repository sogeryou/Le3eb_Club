import { createHash } from 'node:crypto';
import { createAssetLedgerService, type LedgerStateSlice } from './assetLedger.js';
import { appendLifecycleAudit } from './lifecycleAudit.js';

export type ExecutedStoreRefund = { transactionId: string; channel: 'GOOGLE_PAY' | 'APPLE_PAY'; eventId: string; executed: true };

/** Records an already executed full store refund. Never invokes a store or moves available balances. */
export function recordStoreRefund(state: LedgerStateSlice, persist: () => void, actor: string, input: ExecutedStoreRefund, now = Date.now()) {
  if (input.executed !== true) throw Error('STORE_REFUND_EXECUTION_REQUIRED');
  const order = state.rechargeOrders.find(row => row.transactionId === input.transactionId && ['SUCCESS', 'REFUNDED'].includes(row.status))
    ?? state.rechargeOrders.find(row => row.transactionId === input.transactionId);
  if (!order) throw Error('STORE_REFUND_ORDER_NOT_FOUND');
  if (order.paymentMethod !== input.channel) throw Error('STORE_REFUND_CHANNEL_MISMATCH');
  const receipt = state.rechargeOrders.flatMap(row => (row.storeRefundEvents ?? []).map(event => ({ orderId: row.id, ...event })))
    .find(event => event.channel === input.channel && event.eventId === input.eventId);
  if (receipt) {
    if (receipt.orderId !== order.id) throw Error('STORE_REFUND_EVENT_CONFLICT');
    return { ledgerId: receipt.ledgerId, alreadyRecorded: true };
  }
  const ledgerId = order.storeRefundEvents?.[0]?.ledgerId ?? 'store_refund_' + createHash('sha256').update(`${input.channel}:${order.id}`).digest('hex');
  if (!['SUCCESS', 'REFUNDED'].includes(order.status)) throw Error('STORE_REFUND_ORDER_NOT_PAID');
  if (order.status === 'REFUNDED' && !order.storeRefundEvents?.length) throw Error('STORE_REFUND_LEGACY_RECONCILIATION_REQUIRED');
  const index = state.rechargeOrders.indexOf(order), ledgerCount = state.walletTransactions.length, auditCount = state.auditLogs.length;
  state.rechargeOrders[index] = { ...order, status: 'REFUNDED', storeRefundEvents: [
    ...(order.storeRefundEvents ?? []), { channel: input.channel, eventId: input.eventId, ledgerId, recordedAt: now },
  ] };
  try {
    if (!order.storeRefundEvents?.length) state.walletTransactions.unshift({ id: ledgerId, userId: order.userId, type: 'STORE_REFUND',
      currency: 'COIN', balanceEffect: 'NONE', amount: -order.coins, balanceAfter: state.wallets[order.userId]?.balance ?? 0,
      referenceId: order.id, timestamp: now, description: 'Already executed store refund; no available balance movement' });
    appendLifecycleAudit(state, actor, 'STORE_REFUND_EVENT_RECORDED', 'recharge', order.id,
      { channel: input.channel, eventHash: createHash('sha256').update(input.eventId).digest('hex'), ledgerId }, now);
    if (order.storeRefundEvents?.length) persist();
    else createAssetLedgerService(state, persist).recordStoreRefundNotice({
      userId: order.userId, rechargeOrderId: order.id, channel: input.channel, eventId: input.eventId,
      coins: order.coins, actorId: actor, timestamp: now,
    });
  } catch (error) {
    state.rechargeOrders[index] = order;
    state.walletTransactions.splice(0, state.walletTransactions.length - ledgerCount);
    state.auditLogs.splice(0, state.auditLogs.length - auditCount);
    throw error;
  }
  return { ledgerId, alreadyRecorded: Boolean(order.storeRefundEvents?.length) };
}
