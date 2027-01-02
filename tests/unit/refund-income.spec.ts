import { buildPlayerWork } from '../../backend/domain/playerWork.js';
import { expect, it } from 'vitest';
import { createAssetLedgerService, verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import { defaultState } from '../../backend/state/jsonState.js';
import { refundIncome } from '../../backend/domain/refundIncome.js';
import { recoverPurchase, recordStoreRefund } from '../../backend/domain/storeRefund.js';

function setup(coins = 10) {
  const state = defaultState();
  state.users.push({ id: 'u', username: 'Test', email: 'test@example.invalid', passwordHash: '', role: 'USER', createdAt: 1, region: 'ar' });
  const ledger = createAssetLedgerService(state, () => {});
  const credit = (id: string, amount: number) => {
    state.rechargeOrders.push({ id, userId: 'u', transactionId: id, amount: 1, coins: amount, packageId: 'p',
      paymentMethod: 'APPLE_PAY', status: 'SUCCESS', timestamp: 1 });
    ledger.recordRecharge({ userId: 'u', rechargeOrderId: id, amount, timestamp: 2, description: 'Test' });
  };
  credit('a', coins);
  const refund = (id = 'a', save = () => {}) => recordStoreRefund(state, save, 'admin', {
    transactionId: id, channel: 'APPLE_PAY', eventId: id, executed: true, fullRefund: true });
  const gift = (coinAmount = 10, diamondAmount = 7, giftId = 'gift') =>
    ledger.recordGiftSend({ senderUserId: 'u', recipientUserId: 'p', giftId, coinAmount, diamondAmount });
  const payout = { userId: 'p', withdrawalId: 'wd', diamondAmount: 3 };
  return { state, ledger, refund, credit, gift, payout };
}

it('rolls back both wallets, audit and lots and retries once across refund channels', () => {
  const { state, ledger, refund, gift } = setup();
  gift();
  const before = structuredClone(state);
  expect(() => refund('a', () => { throw Error('disk'); })).toThrow('disk');
  expect(state).toEqual(before);
  recoverPurchase(state, () => {}, 'admin', state.rechargeOrders[0], Date.now());
  refund(); refund();
  expect(ledger.readUserAccounts('p')).toMatchObject({ diamondAvailable: 0, diamondFrozen: 7 });
  expect(ledger.readUserAccounts('u').recoverableDebt).toBe(10);
  expect(state.auditLogs.filter(a => a.action === 'REFUND_INCOME_REVIEW')).toHaveLength(1);
  expect(verifyLedgerInvariants(state).balanced).toBe(true);
});

it('floors each recharge share without assigning the largest remainder', () => {
  const { state, ledger, credit, refund, gift } = setup(4);
  credit('b', 6);
  gift();
  refund();
  expect(ledger.readUserAccounts('p').diamondFrozen).toBe(2);
  refund('b');
  expect(ledger.readUserAccounts('p')).toMatchObject({ diamondFrozen: 6, diamondAvailable: 1 });
  expect(verifyLedgerInvariants(state).balanced).toBe(true);
});

it('leaves mixed withdrawals and missing links for review, independently freezes proven income', () => {
  const { state, ledger, credit, refund, gift, payout } = setup(2);
  credit('b', 13);
  gift(5, 3, 'mixed');
  gift(5, 3, 'missing');
  gift(5, 4, 'clear');
  ledger.recordWithdrawalHold({ ...payout, diamondAmount: 1 });
  ledger.recordWithdrawalSettle({ ...payout, diamondAmount: 1, fromFrozen: true });
  state.assetAllocationEdges = state.assetAllocationEdges!.filter(e => e.targetId !== 'missing' || e.edgeType !== 'MINT_DIAMOND').map((e,i) => ({...e, seq: i+1}));
  refund('b');
  expect(refundIncome(state).map(r => [r.lot.sourceRefId, r.uncertain, r.frozen])).toEqual([
    ['mixed', true, 0], ['missing', true, 0], ['clear', false, 4],
  ]);
  expect(ledger.readUserAccounts('p')).toMatchObject({ diamondFrozen: 4, diamondAvailable: 5 });
  expect(verifyLedgerInvariants(state).balanced).toBe(true);
});

it('does not substitute other earnings after an H reversal', () => {
  const { state, ledger, refund, gift } = setup();
  const { diamondLot } = gift(5, 5);
  ledger.recordTradeRefund({ id: 'H', buyer: 'u', recipient: 'p', coins: 1, diamonds: 1,
    actorId: 'admin', lotId: diamondLot!.id }, {});
  gift(5, 3, 'clear');
  ledger.recordAdminAdjust({ userId: 'p', diamondDelta: 20, reason: 'Other' });
  refund();
  expect(ledger.readUserAccounts('p')).toMatchObject({ diamondAvailable: 24, diamondFrozen: 3 });
  expect(refundIncome(state).find(r => r.lot.id === diamondLot!.id)?.uncertain).toBe(true);
  expect(verifyLedgerInvariants(state).balanced).toBe(true);
});

it('keeps converted coins, absorbs settled shares, and holds only the remainder', () => {
  const { state, ledger, gift, payout, refund } = setup();
  gift();
  ledger.recordWithdrawalSettle({ ...payout, fromFrozen: false });
  ledger.recordExchange({ userId: 'p', exchangeId: 'e', diamonds: 2, coins: 1, policyId: 'fixture' });
  refund();
  expect(ledger.readUserAccounts('p')).toMatchObject({ diamondAvailable: 0, diamondFrozen: 2, availableCoins: 1 });
  expect(refundIncome(state)[0]).toMatchObject({ manual: 2, paid: 3, frozen: 2 });
  expect(verifyLedgerInvariants(state).balanced).toBe(true);
});

it('freezes delayed order income when settlement follows the refund, without reducing work income', () => {
  const { state, ledger, refund } = setup();
  const order = { id: 'o', userId: 'u', status: 'CREATED', fundingStatus: 'HELD', totalPrice: 10,
    companionId: 'cp', createdAt: 1, serviceName: 'test', quantity: 1, unitPrice: 10 } as const;
  state.orders.push(order);
  ledger.recordOrderHold({ userId: 'u', orderId: 'o', amount: 10 });
  refund();
  state.orders[0] = { ...order, fundingStatus: 'SPENT', status: 'COMPLETED', settlementDone: true };
  const input = { buyerUserId: 'u', companionUserId: 'p', orderId: 'o', totalPrice: 10, settlementDiamonds: 6, held: true };
  ledger.recordOrderComplete(input);
  ledger.recordOrderComplete(input);
  expect(ledger.readUserAccounts('p')).toMatchObject({ diamondAvailable: 0, diamondFrozen: 6 });
  expect(buildPlayerWork(state, { id: 'cp', userId: 'p' }).days.at(-1)?.diamonds).toBe(6);
  expect(state.walletTransactions.filter(t => t.type === 'INCOME')).toMatchObject([{ amount: 6 }]);
  expect(verifyLedgerInvariants(state).balanced).toBe(true);
});

it('allows confirmation of a real payment and does not move paid income twice', () => {
  const { state, ledger, refund, gift, payout } = setup();
  gift(10, 3);
  ledger.recordWithdrawalHold(payout);
  refund();
  expect(refundIncome(state)[0]).toMatchObject({ frozen: 0, pending: 3 });
  ledger.recordWithdrawalSettle({ ...payout, fromFrozen: true });
  refund();
  expect(refundIncome(state)).toEqual([]);
  expect(ledger.readUserAccounts('p')).toMatchObject({ diamondAvailable: 0, diamondFrozen: 0 });
  expect(verifyLedgerInvariants(state).balanced).toBe(true);
});

it('keeps unrelated lots available and does not block after fully paid mixed income', () => {
  const { state, ledger, credit, refund, gift } = setup(4);
  credit('b', 6);
  gift();
  ledger.recordWithdrawalSettle({ userId: 'p', withdrawalId: 'paid', diamondAmount: 7, fromFrozen: false });
  ledger.recordAdminAdjust({ userId: 'p', diamondDelta: 4, reason: 'Independent' });
  refund();
  expect(refundIncome(state)).toEqual([]);
  expect(ledger.readUserAccounts('p')).toMatchObject({ diamondFrozen: 0, diamondAvailable: 4 });
  expect(verifyLedgerInvariants(state).balanced).toBe(true);
});

it('reverts a failed recovery and never debits an untraceable amount or another lot', () => {
  const { state, ledger, refund, gift } = setup();
  gift();
  refund();
  const [item] = refundIncome(state);
  const decision = { id: 'd', lotId: item.lot.id, purchaseId: 'a', userId: 'p', amount: 7,
    recover: true, actorId: 'second', timestamp: Date.now() };
  const before = structuredClone(state);
  expect(() => createAssetLedgerService(state, () => { throw Error('disk'); }).recordIncomeDecision(decision, {})).toThrow('disk');
  expect(state).toEqual(before);
  expect(() => ledger.recordIncomeDecision({ ...decision, amount: 8 }, {})).toThrow('INCOME_UNAVAILABLE');
  const mint = before.assetAllocationEdges!.find(e => e.edgeType === 'MINT_DIAMOND')!;
  mint.amount++;
  expect(refundIncome(before)[0].uncertain).toBe(true);
  const uncertain = createAssetLedgerService(before, () => {});
  expect(() => uncertain.recordIncomeDecision(decision, {})).toThrow('INCOME_UNAVAILABLE');
  uncertain.recordIncomeDecision({ ...decision, recover: false }, {});
  expect(uncertain.readUserAccounts('p')).toMatchObject({ diamondFrozen: 0, diamondAvailable: 7 });
  expect(uncertain.readUserAccounts('u').recoverableDebt).toBe(10);
});
