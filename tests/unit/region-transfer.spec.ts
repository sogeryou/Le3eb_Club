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
