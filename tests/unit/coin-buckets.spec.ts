import { expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { planLedgerV16Migration, rollbackLedgerV16Migration } from '../../backend/domain/ledgerMigration.js';
import { createAssetLedgerService, migrateStateToV15, verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import { walletDisplayState, formatDebtNotice } from '../../client/components/RegionChangePanel.js';

it('conserves each net wallet, holds and in-flight orders, repays once and restores original bytes', () => {
  const state = defaultState(); state.schemaVersion = 14;
  for (const [userId, balance, giftedBalance] of [['a',20,60],['b',-10,20],['c',100,30],['d',0,0]] as const)
    state.wallets[userId] = { userId, balance, giftedBalance, lastUpdated: 1 };
  state.orders.push({ id: 'hold', userId: 'c', companionId: 'cp', serviceName: 'Test', quantity: 1, unitPrice: 10, totalPrice: 10,
    status: 'CREATED', createdAt: 1, fundingStatus: 'HELD', coinSplit: { purchased: 3, gifted: 7 } });
  state.rechargeOrders.push({ id: 'pay', userId: 'b', amount: 1, coins: 100, packageId: 'usd_1', paymentMethod: 'APPLE_PAY', status: 'PAID', timestamp: 1 });
  const raw = JSON.stringify(state);
  const { migratedState: next, migratedJson, manifest } = planLedgerV16Migration(raw);
  for (const [id, wallet] of Object.entries(state.wallets)) {
    expect(next.wallets[id].balance).toBe(wallet.balance);
    expect(next.wallets[id].availableCoins).toBe(Math.max(0, wallet.balance));
    expect(next.wallets[id].recoverableDebt).toBe(Math.max(0, -wallet.balance));
  }
  expect(next.wallets.c.frozenCoins).toBe(10);
  expect(next.orders).toEqual(state.orders); expect(next.rechargeOrders).toEqual(state.rechargeOrders);
  expect(next.debtObligations?.find(d => d.userId === 'a')).toMatchObject({ repaidAmount: 40, remainingAmount: 0 });
  expect(verifyLedgerInvariants(next).violations).toEqual([]);
  expect(planLedgerV16Migration(migratedJson).migratedJson).toBe(migratedJson);
  expect(rollbackLedgerV16Migration(migratedJson, manifest)).toBe(raw);
  const ledger = createAssetLedgerService(next, () => {});
  ledger.recordAdminAdjust({ userId: 'b', coinDelta: 15, reason: 'Repayment' });
  expect(next.wallets.b).toMatchObject({ balance: 5, recoverableDebt: 0 });
});
it('shows a single balance and localized debt protection', () => {
  expect(walletDisplayState({ balance: -14 })).toEqual({ available: 0, debt: 14, blocked: true });
  expect(walletDisplayState({ balance: 50 })).toEqual({ available: 50, debt: 0, blocked: false });
  for (const locale of ['ar','en','tr']) expect(formatDebtNotice(locale,14)).toContain('14');
});

it('upgrades an existing v15 ledger without rewriting history or subtracting debt twice', () => {
  const state = defaultState();
  state.schemaVersion = 15;
  state.wallets.u = { userId: 'u', balance: 20, giftedBalance: 60, lastUpdated: 5 };
  migrateStateToV15(state, 5);
  const raw = JSON.stringify(state);
  const { migratedState: next, manifest, migratedJson } = planLedgerV16Migration(raw);
  expect(next.wallets.u).toMatchObject({ availableCoins: 20, balance: 20, recoverableDebt: 0 });
  expect(next.assetLedgerEntries?.slice(0, state.assetLedgerEntries?.length)).toEqual(state.assetLedgerEntries);
  expect(next.assetLedgerEntries?.at(-1)).toMatchObject({ category: 'DEBT_REPAY',
    deltas: { COIN_AVAILABLE: -40, RECOVERABLE_DEBT: -40 } });
  expect(next.assetAllocationEdges?.at(-1)).toMatchObject({ edgeType: 'DEBT_REPAY', amount: 40 });
  expect(manifest).toMatchObject({ migratedUsers: 1, createdEntries: 1, createdEdges: 1, createdDebts: 0 });
  expect(planLedgerV16Migration(migratedJson).migratedJson).toBe(migratedJson);
  expect(rollbackLedgerV16Migration(migratedJson, manifest)).toBe(raw);
  state.wallets.u.balance++;
  expect(() => planLedgerV16Migration(JSON.stringify(state))).toThrow('COIN_MIGRATION_CONFLICT');
});
