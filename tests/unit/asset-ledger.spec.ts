import { describe, expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { createAssetLedgerService, allocateProportionalDiamonds, protectLedger, verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import { planLedgerV16Migration, rollbackLedgerV16Migration } from '../../backend/domain/ledgerMigration.js';

const userId = 'buyer';
const credit = (rechargeOrderId: string, amount: number) => ({ rechargeOrderId, userId, amount, description: 'test', timestamp: 1 });
function fixture() {
  const state = defaultState();
  const service = createAssetLedgerService(state, () => {});
  return { state, service };
}

describe('unified coin ledger', () => {
  it('allocates Hamilton remainders exactly, using sequence to break ties', () => {
    const sources = [3, 1, 2].map(seq => ({ seq, amount: 1 }));
    expect(allocateProportionalDiamonds(sources, 2)).toEqual([0,1,1]);
    expect(allocateProportionalDiamonds([{ amount: 60, seq: 1 },{ amount: 40, seq: 2 }], 7)).toEqual([4,3]);
    expect(allocateProportionalDiamonds(sources, 0)).toEqual([0,0,0]);
  });

  it('requires whole amounts and exact retry payloads, freezes history and rejects deletion', () => {
    const { state, service } = fixture();
    for (const n of [NaN, Infinity, -1, 0, 0.1, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => service.recordRecharge(credit('invalid', n))).toThrow('LEDGER_AMOUNT_INVALID');
    }
    const first = service.recordRecharge(credit('a', 100));
    expect(service.recordRecharge(credit('a', 100)).entry).toBe(first.entry);
    expect(() => service.recordRecharge(credit('a', 10))).toThrow('LEDGER_IDEMPOTENCY_CONFLICT');
    expect(() => { first.entry.deltas.COIN_AVAILABLE = 0; }).toThrow();
    service.recordAdminAdjust({ userId, coinDelta: -10, reason: 'debit' });
    expect(Object.isFrozen(state.assetAllocationEdges![0])).toBe(true);
    protectLedger(state)();
    state.assetLedgerEntries!.shift();
    expect(() => protectLedger(state)).toThrow('LEDGER_APPEND_ONLY');
    expect(service.verifyInvariants().balanced).toBe(false);
  });

  it('consumes original recharge first, then FIFO, and repays same-time debts in insertion order', () => {
    const { service, state } = fixture();
    const first = service.recordRecharge(credit('a', 50));
    const second = service.recordRecharge(credit('b', 40));
    service.recordRefundClawback(credit('b', 40));
    expect(first.lot?.remainingAmount).toBe(50);
    expect(second.lot?.remainingAmount).toBe(0);
    service.recordAdminAdjust({ userId, coinDelta: -50, reason: 'spent' });
    service.recordRecharge(credit('c', 40));
    service.recordAdminAdjust({ userId, coinDelta: -40, reason: 'spent' });
    service.recordRefundClawback(credit('a', 50));
    service.recordRefundClawback(credit('c', 40));
    service.recordRewardGrant({ userId, rewardId: 'gift', amount: 30, description: 'reward' });
    expect(service.readUserAccounts(userId).recoverableDebt).toBe(60);
    service.recordRecharge(credit('d', 30));
    expect(state.debtObligations!.map(d => d.remainingAmount)).toEqual([0,30]);
    expect(service.readUserAccounts(userId)).toMatchObject({ availableCoins: 0, recoverableDebt: 30 });
    const before = structuredClone(state);
    const failing = createAssetLedgerService(state, () => { throw Error('ENOSPC'); });
    expect(() => failing.recordRecharge(credit('e', 50))).toThrow('ENOSPC');
    expect(state).toEqual(before);
    service.recordRecharge(credit('e', 50));
    expect(service.readUserAccounts(userId)).toMatchObject({ availableCoins: 20, recoverableDebt: 0 });
    expect(service.verifyInvariants().violations).toEqual([]);
  });

  it('preserves legacy holds, negative purchased balances and history, retries and rolls back exactly', () => {
    const state = defaultState();
    state.schemaVersion = 14;
    state.wallets.buyer = { userId, balance: -10, giftedBalance: 20, lastUpdated: 5 };
    state.orders.push({ id: 'old', userId, status: 'CREATED', fundingStatus: 'HELD', totalPrice: 50,
      companionId: 'x', createdAt: 1, serviceName: 'test', quantity: 1, unitPrice: 50 });
    const raw = JSON.stringify(state);
    const migration = planLedgerV16Migration(raw, 20);
    expect(planLedgerV16Migration(raw, 25).migratedJson).toBe(migration.migratedJson);
    const retry = planLedgerV16Migration(migration.migratedJson);
    expect(retry.manifest.createdEntries).toBe(0);
    expect(retry.migratedJson).toBe(migration.migratedJson);
    expect(rollbackLedgerV16Migration(retry.migratedJson, migration.manifest)).toBe(raw);
    expect(() => rollbackLedgerV16Migration('changed', migration.manifest)).toThrow('MIGRATION_ROLLBACK_CONFLICT');
    const migrated = migration.migratedState;
    migrated.orders[0].fundingStatus = 'RELEASED';
    const ledger = createAssetLedgerService(migrated, () => {});
    ledger.recordOrderRelease({ userId, orderId: 'old' });
    expect(ledger.readUserAccounts(userId)).toMatchObject({ availableCoins: 40, recoverableDebt: 0 });
    expect(verifyLedgerInvariants(migrated).violations).toEqual([]);
  });

  it('rolls back and replays a combined operator correction without a second credit', () => {
    const { service, state } = fixture();
    const input = { userId, reason: 'correction', coinDelta: 40, diamondDelta: 15, idempotencyKey: 'admin-request' };
    const before = structuredClone(state);
    const failing = createAssetLedgerService(state, () => { throw Error('ENOSPC'); });
    expect(() => failing.recordAdminAdjust(input)).toThrow('ENOSPC');
    expect(state).toEqual(before);
    expect(service.recordAdminAdjust(input)).toEqual(service.recordAdminAdjust(input));
    expect(() => service.recordAdminAdjust({ ...input, diamondDelta: 25 })).toThrow('LEDGER_IDEMPOTENCY_CONFLICT');
    expect(service.readUserAccounts(userId)).toMatchObject({ availableCoins: 40, diamondAvailable: 15 });
    expect(service.verifyInvariants().violations).toEqual([]);
  });

  it('reconciles each of 500 seeded mutations', () => {
    const { service } = fixture();
    let seed = 20261212;
    for (let i = 0; i < 500; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const amount = 1 + seed % 50;
      const balances = service.readUserAccounts(userId);
      if (seed % 3 === 0) service.recordRewardGrant({ userId, amount, rewardId: String(i), description: 'campaign' });
      else if (seed % 3 === 1 && balances.availableCoins >= amount)
        service.recordAdminAdjust({ userId, coinDelta: -amount, reason: 'adjust' });
      else service.recordRecharge(credit(String(i), amount));
      expect(service.verifyInvariants().violations).toEqual([]);
    }
  }, 30000);
});

it('does not reclaim twice after a partially spent purchase, even on retries after debt repayment', () => {
  const { service, state } = fixture();
  state.rechargeOrders.push({ id: 'original', transactionId: 'receipt', userId, amount: 1, coins: 100,
    packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', status: 'SUCCESS', timestamp: 1 });
  const purchase = credit('original', 100);
  service.recordRecharge(purchase);
  service.recordAdminAdjust({ userId, coinDelta: -65, reason: 'Spent' });
  const refund = { ...purchase, actorId: 'operator', timestamp: 3 };
  const posted = service.recordRefundClawback(refund);
  expect(posted).toMatchObject({ reclaimed: 35, debtCreated: 65 });
  expect(state.auditLogs.filter(a => a.action === 'RECHARGE_CHARGEBACK')).toMatchObject([{
    actorUserId: 'operator', targetId: 'original', metadata: { transactionId: 'receipt',
      ledgerEntryId: posted.entry.id, debtId: posted.debtObligation!.id },
  }]);
  expect(state.riskEvents).toMatchObject([{ type: 'NEGATIVE_BALANCE', status: 'OPEN', relatedEntityId: 'original' }]);
  const retry = () => {
    const before = structuredClone(state);
    expect(service.recordRefundClawback(refund)).toMatchObject({ idempotentReplay: true, entry: { id: posted.entry.id } });
    expect(() => service.recordRefundClawback({ ...refund, amount: 101 })).toThrow('LEDGER_IDEMPOTENCY_CONFLICT');
    expect(() => service.recordRefundClawback({ ...refund, idempotencyKey: 'another' })).toThrow('LEDGER_REFUND_ALREADY_CLAWED_BACK');
    expect(state).toEqual(before);
  };
  retry();
  service.recordRewardGrant({ userId, rewardId: 'reward', amount: 15, description: 'Bonus' });
  expect(service.readUserAccounts(userId)).toMatchObject({ availableCoins: 0, recoverableDebt: 50 });
  service.recordAdminAdjust({ userId, coinDelta: 10, reason: 'Credit' });
  expect(service.readUserAccounts(userId)).toMatchObject({ availableCoins: 0, recoverableDebt: 40 });
  const topUp = credit('subsequent', 60);
  service.recordRecharge(topUp);
  expect(service.recordRecharge(topUp).idempotentReplay).toBe(true);
  expect(service.readUserAccounts(userId)).toMatchObject({ availableCoins: 20, recoverableDebt: 0 });
  retry();
  expect(state.walletTransactions.filter(t => t.type === 'REFUND')).toHaveLength(1);
  expect(service.verifyInvariants().violations).toEqual([]);
});
