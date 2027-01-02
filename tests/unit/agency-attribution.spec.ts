import { expect, it } from 'vitest';
import { defaultState, migrateState } from '../../backend/state/jsonState.js';
import { createAssetLedgerService, verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import { validateSnapshot } from '../../scripts/pg-import.js';

const boundary = Date.parse('2027-01-04T00:00:00+03:00');
function fixture() {
  const state = defaultState();
  const ledger = createAssetLedgerService(state, () => {});
  ledger.recordAdminAdjust({ userId: 'b', coinDelta: 150, reason: 'Test', timestamp: 1 });
  for (const id of ['a','b']) {
    state.agencies!.push({ id, publicId: id === 'a' ? '111111' : '222222', ownerId: 'owner-' + id, region: 'ar',
      profile: { name: 'Team ' + id, intro: '' }, status: 'ACTIVE', version: 1, createdAt: 2 });
    state.agencyMemberships!.push({ id: 'lead-' + id, userId: 'owner-' + id, agencyId: id, joinedAt: 3 });
  }
  state.agencyMemberships!.push({ id: 'first', userId: 'p', agencyId: 'a', joinedAt: 4 });
  const params = (orderId: string, timestamp: number) => ({ orderId, timestamp, held: false, buyerUserId: 'b',
    companionUserId: 'p', totalPrice: 20, settlementDiamonds: 17 });
  return { state, ledger, params };
}

it('keeps the settlement roster and owner flag despite later transfer, exit and rejoining', () => {
  const { state, ledger, params } = fixture();
  const rows = state.agencyOrderAttributions!;
  ledger.recordOrderComplete(params('one', boundary - 1));
  state.agencies![0].ownerId = 'p';
  ledger.recordOrderComplete(params('two', boundary));
  state.agencies![0].ownerId = 'owner-a';
  Object.assign(state.agencyMemberships![2], { leftAt: boundary + 1, leaveMethod: 'VOLUNTARY_APPROVED' });
  ledger.recordOrderComplete(params('three', boundary + 2));
  state.agencyMemberships!.push({ id: 'next', agencyId: 'b', userId: 'p', joinedAt: boundary + 3 });
  ledger.recordOrderComplete(params('four', boundary + 4));
  expect(rows).toMatchObject([
    { id: 'one', agencyId: 'a', membershipId: 'first', ownerId: 'owner-a', ownerOrder: false, settledAt: boundary - 1 },
    { id: 'two', agencyId: 'a', membershipId: 'first', ownerId: 'p', ownerOrder: true, settledAt: boundary },
    { id: 'three', ownerOrder: false },
    { id: 'four', agencyId: 'b', membershipId: 'next', ownerId: 'owner-b', ownerOrder: false },
  ]);
  expect(rows[2]).not.toHaveProperty('agencyId');
  expect(rows.map(r => r.diamonds)).toEqual([17,17,17,17]);
  expect(ledger.readUserAccounts('p').diamondAvailable).toBe(68);
  expect(ledger.readUserAccounts('b').availableCoins).toBe(70);
  expect(state.diamondWallets['owner-a']).toBeUndefined();
  expect(state.diamondWallets['owner-b']).toBeUndefined();
  expect(state.assetLedgerEntries!.map(e => e.category)).toEqual(['ADMIN_ADJUST', ...Array(4).fill(['ORDER_PAY','ORDER_INCOME']).flat()]);
  expect(state.walletTransactions).toHaveLength(9);
  expect(verifyLedgerInvariants(state).balanced).toBe(true);
  expect(validateSnapshot(state).agencyOrderAttributions).toEqual(rows);
  const restored = JSON.parse(JSON.stringify(state));
  const retry = createAssetLedgerService(restored, () => { throw Error('unexpected save'); });
  expect(retry.recordOrderComplete(params('one', boundary + 5)).idempotentReplay).toBe(true);
  expect(restored.agencyOrderAttributions).toEqual(rows);
  rows[0].diamonds++;
  expect(() => validateSnapshot(state)).toThrow('AGENCY_ORDER_ATTRIBUTION_INVALID');
});

it('rolls back a failed write, excludes gifts and does not backfill historical settlement retries', () => {
  const { state, ledger, params } = fixture();
  ledger.recordGiftSend({ senderUserId: 'b', recipientUserId: 'p', coinAmount: 10, diamondAmount: 9, giftId: 'g' });
  expect(state.agencyOrderAttributions).toEqual([]);
  const before = structuredClone(state);
  const input = params('failed', boundary);
  expect(() => createAssetLedgerService(state, () => { throw Error('disk'); }).recordOrderComplete(input)).toThrow('disk');
  expect(state).toEqual(before);
  ledger.recordOrderComplete(input);
  expect(state.agencyOrderAttributions).toHaveLength(1);
  delete state.agencyOrderAttributions;
  const restored = migrateState(JSON.parse(JSON.stringify(state)));
  expect(createAssetLedgerService(restored, () => {}).recordOrderComplete(input).idempotentReplay).toBe(true);
  expect(restored.agencyOrderAttributions).toEqual([]);
  expect(verifyLedgerInvariants(restored).balanced).toBe(true);
});

it('uses the membership at posting rather than reservation, and ignores cancellations', () => {
  const { state, ledger, params } = fixture();
  const reserve = (id: string) => {
    state.orders.push({ id, userId: 'b', companionId: 'cp', status: 'CREATED', fundingStatus: 'HELD',
      unitPrice: 20, totalPrice: 20, quantity: 1, serviceName: 'fixture', createdAt: 5 });
    ledger.recordOrderHold({ userId: 'b', orderId: id, amount: 20, timestamp: 5 });
  };
  reserve('held');
  reserve('cancelled');
  Object.assign(state.agencyMemberships![2], { leftAt: 6, leaveMethod: 'OWNER_REMOVED' });
  state.agencyMemberships!.push({ id: 'second', agencyId: 'b', userId: 'p', joinedAt: 7 });
  state.orders[1].status = 'CANCELLED';
  state.orders[1].fundingStatus = 'RELEASED';
  ledger.recordOrderRelease({ userId: 'b', orderId: 'cancelled', timestamp: 8 });
  expect(state.agencyOrderAttributions).toEqual([]);
  state.orders[0].status = 'COMPLETED';
  state.orders[0].fundingStatus = 'SPENT';
  ledger.recordOrderComplete({ ...params('held', 9), held: true });
  expect(state.agencyOrderAttributions).toMatchObject([
    { id: 'held', membershipId: 'second', agencyId: 'b', ownerId: 'owner-b', diamonds: 17 },
  ]);
  expect(verifyLedgerInvariants(state).balanced).toBe(true);
});
