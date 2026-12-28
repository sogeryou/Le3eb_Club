import { createAssetLedgerService, migrateStateToV16 } from '../../backend/domain/assetLedger.js';
import { expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { previewTransfer, confirmTransfer } from '../../backend/domain/regionTransfer.js';
import { createHash } from 'node:crypto';

function fixture() {
  const state = defaultState();
  state.users.push({ id: 'u', username: 'Test', email: 'test@example.invalid', passwordHash: '', role: 'USER', createdAt: 1, region: 'ar' });
  state.wallets.u = { userId: 'u', balance: 100, giftedBalance: 30, lastUpdated: 1 };
  state.diamondWallets.u = { userId: 'u', balance: 20, lastUpdated: 1 };
  migrateStateToV16(state);
  let saves = 0;
  const ctx = { ...state, agencyState: state, ledgerState: state, ledger: createAssetLedgerService(state, () => ctx.persistState()), getUserById: (id: string) => state.users.find(u => u.id === id),
    persistState: () => { saves++; }, appendAuditLog: (actorUserId: string, action: string, targetType: 'user', targetId: string, metadata: Record<string, unknown>) => {
      state.auditLogs.unshift({ id: 'a', actorUserId, action, targetType, targetId, metadata, timestamp: 1, prevHash: 'GENESIS', hash: createHash('sha256').update(action).digest('hex') });
    } };
  const preview = () => previewTransfer(ctx, 'admin', 'u', { target: 'tr', reason: 'Verified' }, 10, book);
  const confirm = (quote: ReturnType<typeof preview>) => confirmTransfer(ctx, 'admin', 'u', quote, 11, book);
  return { state, ctx, preview, confirm, saves: () => saves };
}
import { conversion, priceBook } from '../../backend/policy/regionPrices.js';
import { makeMoneyConfig } from '../../backend/policy/moneyConfig.js';
const book = priceBook({ tr: { coinsPerUsd: 67, rechargeAmountsUsd: [5, 2], sandboxChannelFeeUsd: 0.1 } }, makeMoneyConfig());
it('uses the smallest USD package after fees, falls back globally and floors only once', () => {
  expect(conversion(100, 'ar', 'tr', book)).toMatchObject({ rate: '127/200', targetCoins: 63 });
  expect(conversion(1, 'ar', 'tr', book).targetCoins).toBe(0);
  expect(conversion(127, 'tr', 'ar', book).targetCoins).toBe(200);
  expect(conversion(Number.MAX_SAFE_INTEGER, 'ar', 'en', book).targetCoins).toBe(Number.MAX_SAFE_INTEGER);
  expect(() => conversion(Number.MAX_SAFE_INTEGER, 'tr', 'ar', book)).toThrow('REGION_BALANCE_INVALID');
  expect(() => priceBook({ tr: { currency: 'TRY' } })).toThrow();
});
it('atomically posts conversion and diamond clearing, audits and rejects replay', () => {
  const f = fixture(); const quote = f.preview();
  expect(f.saves()).toBe(0);
  f.confirm(quote);
  expect(f.state.wallets.u.balance).toBe(63);
  expect(f.state.diamondWallets.u.balance).toBe(0);
  expect(f.state.walletTransactions.map(t => t.amount)).toEqual([-20,-37]);
  expect(f.state.auditLogs[0]).toMatchObject({ actorUserId: 'admin', metadata: { executedAt: 11, coins: 100, diamonds: 20,
    targetCoins: 63, diamondsAfter: 0, from: 'ar', target: 'tr', rate: '127/200' } });
  expect(() => f.confirm(quote)).toThrow();
  expect(f.saves()).toBe(1);
  const reverse = previewTransfer(f.ctx, 'admin', 'u', { target: 'ar', reason: 'Verified' }, 12, book);
  confirmTransfer(f.ctx, 'admin', 'u', reverse, 13, book);
  expect(f.state.wallets.u.balance).toBe(99);
  expect(f.ctx.ledger.verifyInvariants().balanced).toBe(true);
  expect(() => f.confirm(quote)).toThrow('REGION_ASSETS_CHANGED');
});
it('rolls back external and ledger mutations on persistence failure', () => {
  const f = fixture(); const before = structuredClone(f.state);
  f.ctx.persistState = () => { throw Error('disk full'); };
  expect(() => f.confirm(f.preview())).toThrow('disk full');
  expect(f.state).toEqual(before);
});
it('binds preview to actor, price, expiry, assets and target', () => {
  const f = fixture(); const q = f.preview();
  expect(() => confirmTransfer(f.ctx, 'other', 'u', q, 11, book)).toThrow('REGION_ASSETS_CHANGED');
  expect(() => confirmTransfer(f.ctx, 'admin', 'u', q, 11, priceBook({}))).toThrow('REGION_ASSETS_CHANGED');
  expect(() => confirmTransfer(f.ctx, 'admin', 'u', q, q.expiresAt, book)).toThrow('REGION_REQUEST_EXPIRED');
  expect(() => f.confirm({ ...q, target: 'en' })).toThrow('REGION_ASSETS_CHANGED');
  f.ctx.ledger.recordAdminAdjust({ userId: 'u', coinDelta: 10, reason: 'credit' });
  expect(() => f.confirm(q)).toThrow('REGION_ASSETS_CHANGED');
});
it.each(['CREATED','ACCEPTED','IN_SERVICE','AWAITING_COMPLETION','DISPUTED','COMPLETED'] as const)('blocks %s including unsettled completions', status => {
  const f = fixture(); const q = f.preview();
  f.state.orders.push({ id: 'order', userId: 'u', companionId: 'c', serviceName: 'Fixture', quantity: 1, unitPrice: 7, totalPrice: 7, status, createdAt: 1 });
  expect(f.preview).toThrow('REGION_ASSETS_PENDING');
  expect(() => f.confirm(q)).toThrow('REGION_ASSETS_PENDING');
});
it.each(['PENDING','PAID','withdraw','frozen','diamond','debt','deletion'] as const)('checks %s before preview and execution', status => {
  const f = fixture(); const q = f.preview();
  if (status === 'PENDING' || status === 'PAID') f.state.rechargeOrders.push({ userId: 'u', id: 'r', status, amount: 1, coins: 100, packageId: 'usd_1', paymentMethod: 'APPLE_PAY', timestamp: 1 });
  if (status === 'withdraw') f.state.withdrawalRequests.push({ id: 'w', userId: 'u', diamondAmount: 1, feeUsd: 0, payoutUsd: 0, channel: 'manual', status: 'PENDING', createdAt: 1 });
  if (status === 'debt') f.state.wallets.u.recoverableDebt = 1;
  if (status === 'frozen') f.state.wallets.u.frozenCoins = 1;
  if (status === 'diamond') f.state.diamondWallets.u.frozenBalance = 1;
  if (status === 'deletion') Object.assign(f.state.users[0], { deletion: {} });
  const before = structuredClone(f.state);
  expect(f.preview).toThrow();
  expect(() => f.confirm(q)).toThrow();
  expect(f.state).toEqual(before);
});

it('rechecks membership before any ledger access and does not write on a blocked transfer', () => {
  const f = fixture();
  const quote = f.preview();
  f.state.agencyMemberships = [{ id: 'term', agencyId: 'agency', userId: 'u', joinedAt: 10 }];
  const before = structuredClone(f.state);
  f.ctx.ledger.readUserAccounts = () => { throw Error('unexpected ledger read'); };
  expect(f.preview).toThrow('REGION_AGENCY_MEMBERSHIP_ACTIVE');
  expect(() => f.confirm(quote)).toThrow('REGION_AGENCY_MEMBERSHIP_ACTIVE');
  expect(f.saves()).toBe(0);
  expect(f.state).toEqual(before);
});

it('fails closed for an active owner even when the membership record is missing', () => {
  const f = fixture();
  f.state.agencies = [{ id: 'a', ownerId: 'u', publicId: '123456', version: 1, createdAt: 2,
    region: 'ar', profile: { name: 'Agency', intro: '' }, status: 'ACTIVE' }];
  expect(f.preview).toThrow('REGION_AGENCY_MEMBERSHIP_ACTIVE');
  f.state.agencies[0].status = 'DISSOLVED';
  expect(f.preview().from).toBe('ar');
});

it('retains transfer quotes even without a coin delta and separates order creation from actual credit', () => {
  const { ctx, state } = fixture();
  const same = priceBook({});
  const move = (target: 'en' | 'tr' | 'ar', now: number, pricing: typeof book) => {
    const quote = previewTransfer(ctx, 'admin', 'u', { target, reason: 'Verified' }, now, pricing);
    return confirmTransfer(ctx, 'admin', 'u', quote, now + 1, pricing);
  };
  const prior = move('en', 10, same);
  const order = { id: 'purchase', userId: 'u', amount: 1, coins: 100, packageId: 'usd_1',
    paymentMethod: 'APPLE_PAY' as const, status: 'SUCCESS' as const, timestamp: 15 };
  state.rechargeOrders.push(order);
  const credit = ctx.ledger.recordRecharge({ userId: 'u', rechargeOrderId: order.id, amount: order.coins,
    timestamp: 20, description: 'Settled purchase' });
  expect(credit.entry.timestamp).toBe(20);
  expect(credit.lot?.originLedgerEntryId).toBe(credit.entry.id);
  expect(credit.entry.timestamp).toBeGreaterThan(order.timestamp);
  const down = move('tr', 30, book);
  const up = move('ar', 40, book);
  const flat = move('en', 50, same);
  expect(state.auditLogs.filter(a => a.action === 'REGION_TRANSFER').map(a => a.metadata)).toEqual([
    expect.objectContaining({ ...flat, executedAt: 51 }),
    expect.objectContaining({ ...up, executedAt: 41 }),
    expect.objectContaining({ ...down, executedAt: 31 }),
    expect.objectContaining({ ...prior, executedAt: 11 }),
  ]);
  expect(recoverPurchase(state, () => {}, 'admin', order, 60)).toMatchObject({ recoveryCoins: 99 });
  expect(state.auditLogs[0].metadata?.conversion).toMatchObject({ steps: [
    { transferId: down.transferId }, { transferId: up.transferId }, { transferId: flat.transferId },
  ] });
  const coinChanges = state.assetLedgerEntries!.filter(e => e.category === 'REGION_CLEAR' && e.currency === 'COIN');
  expect(coinChanges.map(e => e.referenceId)).toEqual([down.transferId, up.transferId]);
  expect(coinChanges.map(e => e.deltas.COIN_AVAILABLE)).toEqual([down.targetCoins - down.coins, up.targetCoins - up.coins]);
  expect(ctx.ledger.verifyInvariants().violations).toEqual([]);
});

it('keeps a same-price chargeback exact when the remaining coins were spent before transfer', () => {
  const { ctx, state } = fixture();
  const purchase = { id: 'r', userId: 'u', coins: 100, amount: 1, packageId: 'usd_1', transactionId: 'receipt',
    paymentMethod: 'GOOGLE_PAY' as const, status: 'SUCCESS' as const, timestamp: 2 };
  state.rechargeOrders.push(purchase);
  const input = { userId: 'u', rechargeOrderId: purchase.id, amount: purchase.coins, description: 'Purchase' };
  ctx.ledger.recordRecharge({ ...input, timestamp: 3 });
  ctx.ledger.recordAdminAdjust({ userId: 'u', coinDelta: -200, reason: 'Spent', timestamp: 4 });
  const same = priceBook({});
  const quote = previewTransfer(ctx, 'admin', 'u', { target: 'en', reason: 'Verified' }, 5, same);
  expect(quote.targetCoins).toBe(0);
  confirmTransfer(ctx, 'admin', 'u', quote, 6, same);
  const refund = { ...input, timestamp: 7, actorId: 'admin', description: 'Chargeback' };
  expect(ctx.ledger.recordRefundClawback(refund)).toMatchObject({ reclaimed: 0, debtCreated: 100 });
  expect(ctx.ledger.recordRefundClawback(refund).idempotentReplay).toBe(true);
  expect(state.debtObligations).toHaveLength(1);
  ctx.ledger.recordRecharge({ ...input, rechargeOrderId: 'later', amount: 110, timestamp: 8 });
  expect(ctx.ledger.readUserAccounts('u')).toMatchObject({ recoverableDebt: 0, availableCoins: 10 });
  expect(ctx.ledger.verifyInvariants().violations).toEqual([]);
});

import { recordStoreRefund, recoverPurchase } from '../../backend/domain/storeRefund.js';
import { buildRefundTrace } from '../../backend/domain/assetLedger.js';

const receipt = { transactionId: 'purchase', channel: 'APPLE_PAY', eventId: 'evt', executed: true, fullRefund: true } as const;
function refundable(start: 'ar' | 'tr' = 'ar', coins = 100, spent = 0) {
  const { ctx, state } = fixture();
  state.users[0].region = start;
  const order = { id: 'r', userId: 'u', transactionId: receipt.transactionId, amount: 1, coins, packageId: 'p',
    paymentMethod: 'APPLE_PAY' as const, status: 'SUCCESS' as const, timestamp: 2 };
  state.rechargeOrders.push(order);
  ctx.ledger.recordRecharge({ userId: 'u', rechargeOrderId: 'r', amount: coins, timestamp: 3, description: 'Credited' });
  ctx.ledger.recordAdminAdjust({ userId: 'u', coinDelta: -100 - spent, timestamp: 4, reason: 'Spent' });
  const move = (target: 'en' | 'tr' | 'ar', now = 10) => {
    const quote = previewTransfer(ctx, 'admin', 'u', { target, reason: 'Verified' }, now, book);
    return confirmTransfer(ctx, 'admin', 'u', quote, now + 1, book);
  };
  const refund = () => recordStoreRefund(state, () => {}, 'finance', receipt, 100);
  return { ctx, state, order, move, refund };
}

it.each([
  ['ar', 'tr', 63], ['tr', 'ar', 157], ['ar', 'en', 100],
] as const)('recovers full store refunds in locked %s → %s units', (from, to, expected) => {
  const { move, refund, state, ctx } = refundable(from);
  move(to);
  expect(refund()).toMatchObject({ recoveryCoins: expected, reclaimed: expected, debtCreated: 0 });
  expect(refund()).toMatchObject({ balanceEffect: 'NONE', alreadyRecorded: true });
  expect(ctx.ledger.readUserAccounts('u').availableCoins).toBe(0);
  expect(buildRefundTrace(state, 'evt')?.refundSummary.mode).toBe('CLAWBACK');
  expect(ctx.ledger.verifyInvariants().violations).toEqual([]);
});

it('floors each leg on round trips, rolls back every write and repays only the converted shortfall', () => {
  const { ctx, state, move, refund } = refundable('ar', 100, 71);
  move('tr'); move('ar', 20); move('en', 30);
  expect(() => ctx.ledger.recordRefundClawback({ userId: 'u', rechargeOrderId: 'r', amount: 100,
    description: 'Unconverted' })).toThrow('LEDGER_REFUND_MISMATCH');
  const before = structuredClone(state);
  expect(() => recordStoreRefund(state, () => { throw Error('disk'); }, 'admin', receipt, 99)).toThrow('disk');
  expect(state).toEqual(before);
  expect(refund()).toMatchObject({ recoveryCoins: 99, reclaimed: 28, debtCreated: 71 });
  expect(state.auditLogs.find(a => a.action === 'STORE_REFUND_RECOVERED')?.metadata?.conversion).toMatchObject({
    originalCoins: 100, steps: [{ after: 63 }, { after: 99 }, { after: 99 }],
  });
  expect(state.debtObligations).toHaveLength(1);
  ctx.ledger.recordRecharge({ userId: 'u', rechargeOrderId: 'new', amount: 80, timestamp: 110, description: 'New' });
  expect(ctx.ledger.readUserAccounts('u')).toMatchObject({ availableCoins: 9, recoverableDebt: 0 });
  expect(ctx.ledger.verifyInvariants().violations).toEqual([]);
});

it('uses zero-delta transfer audits when fully spent and links a subsequent store event to the chargeback', () => {
  const { state, move, ctx, order, refund } = refundable('ar', 100, 100);
  move('tr');
  expect(recoverPurchase(state, () => {}, 'admin', order, 50)).toMatchObject({ reclaimed: 0, debtCreated: 63 });
  expect(refund()).toMatchObject({ alreadyRecorded: true, balanceEffect: 'NONE' });
  expect(state.walletTransactions.filter(t => t.type === 'REFUND')).toHaveLength(1);
  expect(ctx.ledger.verifyInvariants().violations).toEqual([]);
});

it('never substitutes the source amount when a small credit rounds to zero', () => {
  const { move, refund, ctx } = refundable('ar', 1);
  move('tr');
  expect(refund()).toMatchObject({ recoveryCoins: 0, debtCreated: 0, reclaimed: 0 });
  expect(ctx.ledger.verifyInvariants().violations).toEqual([]);
});

it.each(['missing', 'tie', 'rate', 'order', 'broken', 'duplicate'])('routes %s transfer evidence to review without touching funds', fault => {
  const { state, move, refund } = refundable('ar', 100, 100);
  move('tr'); move('ar', 20);
  const logs = state.auditLogs.filter(a => a.action === 'REGION_TRANSFER');
  if (fault === 'missing') state.auditLogs.splice(state.auditLogs.indexOf(logs[0]), 1);
  if (fault === 'tie') logs[1].metadata!.executedAt = 3;
  if (fault === 'rate') logs[1].metadata!.rate = '1/1';
  if (fault === 'order') logs[0].metadata!.executedAt = 11;
  if (fault === 'broken') logs[0].metadata!.from = 'en';
  if (fault === 'duplicate') logs[0].metadata!.transferId = logs[1].metadata!.transferId;
  const before = structuredClone(state.wallets);
  expect(refund()).toMatchObject({ reviewRequired: true, balanceEffect: 'NONE' });
  expect(refund()).toMatchObject({ alreadyRecorded: true });
  expect(state.wallets).toEqual(before);
  expect(state.debtObligations).toHaveLength(0);
  expect(buildRefundTrace(state, 'evt')?.refundSummary.mode).toBe('MANUAL_REVIEW');
});

it('never collects an old notice when a new event arrives', () => {
  const { state, refund } = refundable();
  Object.assign(state.rechargeOrders[0], { status: 'REFUNDED', storeRefundEvents: [
    { channel: 'APPLE_PAY', eventId: 'old', ledgerId: 'notice', recordedAt: 5 },
  ] });
  const before = structuredClone(state.wallets);
  expect(refund()).toMatchObject({ alreadyRecorded: true, ledgerId: 'notice', balanceEffect: 'NONE' });
  expect(state.wallets).toEqual(before);
});
