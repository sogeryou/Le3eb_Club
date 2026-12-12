import { createAssetLedgerService, migrateStateToV15 } from '../../backend/domain/assetLedger.js';
import { expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { regionAssets, submitRegionChange, reviewRegionChange } from '../../backend/domain/regionTransfer.js';
import { createHash } from 'node:crypto';

function fixture() {
  const state = defaultState();
  state.users.push({ id: 'u', username: 'Test', email: 'test@example.invalid', passwordHash: '', role: 'USER', createdAt: 1, region: 'ar' });
  state.wallets.u = { userId: 'u', balance: 100, giftedBalance: 30, lastUpdated: 1 };
  state.diamondWallets.u = { userId: 'u', balance: 20, lastUpdated: 1 };
  migrateStateToV15(state);
  let saves = 0;
  const ctx = { ...state, ledger: createAssetLedgerService(state, () => ctx.persistState()), getUserById: (id: string) => state.users.find(u => u.id === id),
    persistState: () => { saves++; }, appendAuditLog: (actorUserId: string, action: string, targetType: 'user', targetId: string, metadata: Record<string, unknown>) => {
      state.auditLogs.unshift({ id: 'a', actorUserId, action, targetType, targetId, metadata, timestamp: 1, prevHash: 'GENESIS', hash: createHash('sha256').update(action).digest('hex') });
    } };
  const submit = (waiveDiamonds = true) => submitRegionChange(ctx, 'u', { target: 'tr', reason: 'Moving my community', waiveDiamonds, acknowledgedAssetLoss: true, expectedRevision: regionAssets(ctx, 'u').revision }, 10);
  return { state, ctx, submit, saves: () => saves };
}
it('commits assets, region, audit and two explicit ledger entries exactly once', () => {
  const f = fixture(); const request = f.submit();
  expect(reviewRegionChange(f.ctx, request.id, 'admin', 'APPROVE', 'Verified', request.snapshot.revision, 11).status).toBe('APPROVED');
  expect(f.state.wallets.u.balance).toBe(70); expect(f.state.diamondWallets.u.balance).toBe(0);
  expect(f.state.users[0].region).toBe('tr'); expect(f.state.walletTransactions).toHaveLength(2);
  expect(f.state.walletTransactions.every(t => t.description.startsWith('改区清空'))).toBe(true);
  expect(reviewRegionChange(f.ctx, request.id, 'admin', 'APPROVE', 'Verified', request.snapshot.revision, 12).status).toBe('APPROVED');
  expect(f.state.walletTransactions).toHaveLength(2); expect(f.saves()).toBe(2);
});
it('rolls every changed reference back when persistence fails', () => {
  const f = fixture(); const request = f.submit(); const before = structuredClone(f.state);
  f.ctx.persistState = () => { throw new Error('disk full'); };
  expect(() => reviewRegionChange(f.ctx, request.id, 'admin', 'APPROVE', 'Verified', request.snapshot.revision, 11)).toThrow('disk full');
  expect(f.state).toEqual(before);
});
it('requires renewed consent for asset changes, waiver, and no live order or pending withdrawal', () => {
  const f = fixture(); const request = f.submit(); f.state.wallets.u.balance++;
  expect(() => reviewRegionChange(f.ctx, request.id, 'admin', 'APPROVE', 'Verified', request.snapshot.revision, 11)).toThrow('REGION_ASSETS_CHANGED');
  const g = fixture(); const unwaived = g.submit(false);
  expect(() => reviewRegionChange(g.ctx, unwaived.id, 'admin', 'APPROVE', 'Verified', unwaived.snapshot.revision, 11)).toThrow('REGION_DIAMONDS_REQUIRE_WAIVER');
  const h = fixture(); h.state.withdrawalRequests.push({ id: 'w', userId: 'u', diamondAmount: 1, feeUsd: 0, payoutUsd: 0, channel: 'manual', status: 'PENDING', createdAt: 1 });
  const pending = h.submit(); expect(() => reviewRegionChange(h.ctx, pending.id, 'admin', 'APPROVE', 'Verified', pending.snapshot.revision, 11)).toThrow('REGION_ASSETS_PENDING');
});
it('rejects expiry, opposite duplicate decision, and empty reasons', () => {
  const f = fixture(); const request = f.submit();
  expect(() => reviewRegionChange(f.ctx, request.id, 'admin', 'APPROVE', '', request.snapshot.revision, 11)).toThrow();
  expect(() => reviewRegionChange(f.ctx, request.id, 'admin', 'APPROVE', 'Verified', request.snapshot.revision, request.expiresAt)).toThrow('REGION_REQUEST_EXPIRED');
  const g = fixture(); const r = g.submit(); reviewRegionChange(g.ctx, r.id, 'admin', 'REJECT', 'Not justified', r.snapshot.revision, 11);
  expect(() => reviewRegionChange(g.ctx, r.id, 'admin', 'APPROVE', 'Verified', r.snapshot.revision, 12)).toThrow('REGION_REQUEST_CLOSED');
});

it.each(['CREATED', 'ACCEPTED', 'IN_SERVICE', 'AWAITING_COMPLETION', 'DISPUTED', 'COMPLETED'] as const)('blocks %s orders, including unsettled historical completions', status => {
  const f = fixture();
  f.state.orders.push({ id: 'order', userId: 'u', companionId: 'c', serviceName: 'Fixture', quantity: 1, unitPrice: 7, totalPrice: 7, status, createdAt: 1 });
  const request = f.submit(); const before = structuredClone(f.state);
  expect(() => reviewRegionChange(f.ctx, request.id, 'admin', 'APPROVE', 'Verified', request.snapshot.revision, 11)).toThrow('REGION_ASSETS_PENDING');
  expect(f.state).toEqual(before);
});

it('rejects purchased debt and self approval without mutating state', () => {
  const f = fixture(); f.state.wallets.u.balance = 10;
  const request = f.submit(); const before = structuredClone(f.state);
  expect(() => reviewRegionChange(f.ctx, request.id, 'u', 'APPROVE', 'Self', request.snapshot.revision, 11)).toThrow('REGION_REVIEW_FORBIDDEN');
  expect(() => reviewRegionChange(f.ctx, request.id, 'admin', 'APPROVE', 'Verified', request.snapshot.revision, 11)).toThrow('REGION_BALANCE_INVALID');
  expect(f.state).toEqual(before);
});
