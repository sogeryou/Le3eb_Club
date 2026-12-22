import { rollingWithdrawalCount } from '../../backend/routes/diamonds.js';
import { expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { createAssetLedgerService } from '../../backend/domain/assetLedger.js';
import { exchangeQuote, computeWithdraw } from '../../backend/policy/money.js';
import { makeMoneyConfig } from '../../backend/policy/moneyConfig.js';

it('floors once at the configured ratio, including exact large integer products', () => {
  const config = makeMoneyConfig({ exchangeDiamonds: 3, exchangeCoins: 2 });
  expect(exchangeQuote(5, config)).toBe(3);
  expect(exchangeQuote(1)).toBe(1);
  expect(exchangeQuote(Number.MAX_SAFE_INTEGER, config)).toBe(Number(BigInt(Number.MAX_SAFE_INTEGER) * 2n / 3n));
  for (const value of [0, -1, 1, 1.5, Infinity]) expect(() => exchangeQuote(value, config)).toThrow('EXCHANGE_AMOUNT_INVALID');
  expect(() => exchangeQuote(Number.MAX_SAFE_INTEGER, makeMoneyConfig({ exchangeDiamonds: 1 }))).toThrow();
  expect(computeWithdraw(3000)).toMatchObject({ withinLimits: true, feeUsd: 0, payoutUsd: 20 });
  expect(computeWithdraw(2999).reason).toBe('WITHDRAW_BELOW_MIN');
  expect(computeWithdraw(3002).reason).toBe('WITHDRAW_STEP_INVALID');
  expect(computeWithdraw(3003)).toMatchObject({ withinLimits: true, payoutUsd: 20.02 });
  expect(computeWithdraw(249999)).toMatchObject({ withinLimits: true, payoutUsd: 1666.66 });
  expect(computeWithdraw(250000).reason).toBe('WITHDRAW_ABOVE_MAX');
  expect(computeWithdraw(250001).reason).toBe('WITHDRAW_ABOVE_MAX');
  expect(computeWithdraw(3000, makeMoneyConfig({ withdrawPlatformFeeRate: 0.05 })).payoutUsd).toBe(19);
});

it('exchanges only unfrozen diamonds, repays debt first, replays once and rolls back all postings', () => {
  const state = defaultState();
  const ledger = createAssetLedgerService(state, () => {});
  const userId = 'buyer';
  ledger.recordAdminAdjust({ userId, diamondDelta: 150, reason: 'Funding' });
  const payment = { userId, amount: 60, rechargeOrderId: 'receipt', description: 'Recharge' };
  ledger.recordRecharge(payment);
  ledger.recordAdminAdjust({ userId, coinDelta: -60, reason: 'Spend' });
  ledger.recordRefundClawback(payment);
  const hold = { userId, withdrawalId: 'hold', diamondAmount: 50 };
  ledger.recordWithdrawalHold(hold);
  const input = { userId, diamonds: 100, coins: 75, exchangeId: 'swap', policyId: 'v1' };
  const before = structuredClone(state);
  expect(() => ledger.recordExchange({ ...input, diamonds: 101 })).toThrow('WALLET_INSUFFICIENT_DIAMONDS');
  const failing = createAssetLedgerService(state, () => { throw Error('disk full'); });
  expect(() => failing.recordExchange(input)).toThrow('disk full');
  expect(state).toEqual(before);
  const first = ledger.recordExchange(input);
  expect(first.repaidDebt).toBe(60);
  const after = structuredClone(state);
  expect(ledger.recordExchange(input)).toEqual(first);
  expect(() => ledger.recordExchange({ ...input, coins: 76 })).toThrow('LEDGER_IDEMPOTENCY_CONFLICT');
  expect(state).toEqual(after);
  expect(ledger.readUserAccounts(userId)).toMatchObject({ availableCoins: 15, recoverableDebt: 0, diamondAvailable: 0, diamondFrozen: 50 });
  expect(state.walletTransactions.filter(t => t.type === 'EXCHANGE')).toHaveLength(2);
  expect(ledger.verifyInvariants().violations).toEqual([]);
});

it('expires slots exactly seven days after submission and counts paid and approved applications', () => {
  const now = 10 * 86400000;
  const boundary = { userId: 'a', createdAt: now - 7 * 86400000, status: 'PAID' as const };
  const recent = { ...boundary, createdAt: boundary.createdAt + 1 };
  expect(rollingWithdrawalCount([boundary, recent, { ...recent, userId: 'b' },
    { ...recent, status: 'CANCELLED' }, { ...recent, status: 'REJECTED' },
    { ...recent, status: 'PENDING' }, { ...recent, status: 'APPROVED' }], 'a', now)).toBe(3);
  expect(rollingWithdrawalCount([recent], 'a', now + 1)).toBe(0);
});
