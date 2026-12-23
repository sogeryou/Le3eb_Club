import { migrateStateToV16 } from '../../backend/domain/assetLedger.js';
import { expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { recordStoreRefund } from '../../backend/domain/storeRefund.js';

it('records executed store refunds once per purchase and deduplicates channel events without moving frozen/deleted balances', () => {
  const state = defaultState();
  state.rechargeOrders.push({ id: 'r', userId: 'u', transactionId: 'purchase', packageId: 'p', amount: 10, coins: 100,
    paymentMethod: 'APPLE_PAY', status: 'SUCCESS', timestamp: 1 });
  state.wallets.u = { userId: 'u', balance: 0, giftedBalance: 0, lastUpdated: 1 };
  const input = { transactionId: 'purchase', channel: 'APPLE_PAY' as const, eventId: 'event-1', executed: true as const, fullRefund: true as const };
  const before = structuredClone(state.wallets);
  recordStoreRefund(state, () => {}, 'admin', input, 2);
  recordStoreRefund(state, () => {}, 'admin', input, 3);
  recordStoreRefund(state, () => {}, 'admin', { ...input, eventId: 'event-2' }, 4);
  expect(state.wallets).toEqual(before);
  expect(state.walletTransactions).toHaveLength(0);
  expect(state.auditLogs.filter(a => a.action === 'REFUND_REVIEW_REQUIRED')).toHaveLength(1);
  expect(state.rechargeOrders[0].storeRefundEvents).toHaveLength(2);
  expect(() => recordStoreRefund(state, () => {}, 'admin', { ...input, channel: 'GOOGLE_PAY' }, 5)).toThrow('STORE_REFUND_CHANNEL_MISMATCH');
});

it('rolls back event receipt, order, ledger and audit if the record-only refund cannot persist', () => {
  const state = defaultState();
  state.rechargeOrders.push({ id: 'r', userId: 'u', transactionId: 'purchase', packageId: 'p', amount: 10, coins: 100,
    paymentMethod: 'GOOGLE_PAY', status: 'SUCCESS', timestamp: 1 });
  const before = structuredClone(state);
  expect(() => recordStoreRefund(state, () => { throw Error('disk failure'); }, 'admin',
    { transactionId: 'purchase', channel: 'GOOGLE_PAY', eventId: 'event', executed: true, fullRefund: true })).toThrow('disk failure');
  expect(state).toEqual(before);
});

it('rejects cross-order event reuse, ambiguous legacy refunds, and matches paid orders past earlier failed attempts', () => {
  const state = defaultState();
  state.wallets.u = { userId: 'u', balance: 500, giftedBalance: 100, lastUpdated: 1 };
  state.diamondWallets.u = { userId: 'u', balance: 75, lastUpdated: 1 };
  migrateStateToV16(state);
  state.rechargeOrders.push(
    { id: 'failed-1', userId: 'u', transactionId: 'tx-shared', packageId: 'p', amount: 10, coins: 100, paymentMethod: 'GOOGLE_PAY', status: 'FAILED', timestamp: 1 },
    { id: 'paid-1', userId: 'u', transactionId: 'tx-shared', packageId: 'p', amount: 10, coins: 100, paymentMethod: 'GOOGLE_PAY', status: 'SUCCESS', timestamp: 2 },
    { id: 'paid-2', userId: 'u', transactionId: 'tx-2', packageId: 'p', amount: 20, coins: 200, paymentMethod: 'GOOGLE_PAY', status: 'SUCCESS', timestamp: 3 },
    { id: 'legacy-ref', userId: 'u', transactionId: 'tx-legacy', packageId: 'p', amount: 5, coins: 50, paymentMethod: 'APPLE_PAY', status: 'REFUNDED', timestamp: 4 },
  );
  const walletsBefore = structuredClone(state.wallets);
  const diamondsBefore = structuredClone(state.diamondWallets);
  recordStoreRefund(state, () => {}, 'admin', { transactionId: 'tx-shared', channel: 'GOOGLE_PAY', eventId: 'evt-unique', executed: true, fullRefund: true }, 10);
  expect(state.rechargeOrders.find(r => r.id === 'paid-1')?.status).toBe('REFUNDED');
  expect(state.rechargeOrders.find(r => r.id === 'failed-1')?.status).toBe('FAILED');
  expect(state.wallets).toEqual(walletsBefore);
  expect(state.diamondWallets).toEqual(diamondsBefore);
  expect(() => recordStoreRefund(state, () => {}, 'admin', { transactionId: 'tx-2', channel: 'GOOGLE_PAY', eventId: 'evt-unique', executed: true, fullRefund: true }, 11))
    .toThrow('STORE_REFUND_EVENT_CONFLICT');
  expect(() => recordStoreRefund(state, () => {}, 'admin', { transactionId: 'tx-legacy', channel: 'APPLE_PAY', eventId: 'evt-legacy', executed: true, fullRefund: true }, 12))
    .toThrow('STORE_REFUND_LEGACY_RECONCILIATION_REQUIRED');
});
