import { describe, expect, it } from 'vitest';
import { withdrawalCopy } from '../../admin/withdrawalCopy';
import { diamondCopy, diamondErrorText } from '../../client/components/diamondCopy';
import { exchangeCoins, newIdempotencyKey, parseDiamonds, withdrawLimits, withdrawProblem, withdrawQuote } from '../../client/lib/diamondMoney';
import { computeWithdraw, exchangeQuote } from '../../backend/policy/money';
import { makeMoneyConfig } from '../../backend/policy/moneyConfig';

const shape = (value: unknown): unknown => value && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, inner]) => [key, shape(inner)])) : typeof value;

describe('wallet diamond preview', () => {
  const configs = [makeMoneyConfig(), makeMoneyConfig({ withdrawPlatformFeeRate: 0.1, exchangeDiamonds: 3, exchangeCoins: 2 }),
    makeMoneyConfig({ diamondsPerUsd: 100, withdrawMinUsd: 10, withdrawStepUsd: 0.5, maxWithdrawDiamonds: 5000 })];

  it('derives the default limits', () => {
    expect(withdrawLimits(configs[0])).toEqual({ min: 3000, step: 3, max: 249999 });
    expect(withdrawLimits(configs[2])).toEqual({ min: 1000, step: 50, max: 5000 });
  });

  it('agrees with the server rules on every amount it accepts or refuses', () => {
    for (const config of configs) {
      const { min, step, max } = withdrawLimits(config);
      for (const amount of [0, 1, min - step, min - 1, min, min + 1, min + step, max - 1, max, max + 1, max + step]) {
        const server = computeWithdraw(amount, config);
        expect(withdrawProblem(amount, config, Number.MAX_SAFE_INTEGER) ?? undefined, `${config.policyId} ${amount}`).toBe(server.reason);
        if (!server.reason) expect(withdrawQuote(amount, config)).toEqual({ grossUsd: server.grossUsd, feeUsd: server.feeUsd, payoutUsd: server.payoutUsd });
      }
      for (const amount of [1, 2, 3, 99, 100, 101, 250, 12345]) {
        let server = 0;
        try { server = exchangeQuote(amount, config); } catch { /* not exchangeable */ }
        expect(exchangeCoins(amount, config)).toBe(server);
      }
    }
  });

  it('checks the balance last and reads only whole numbers', () => {
    expect(withdrawProblem(3000, configs[0], 2999)).toBe('WALLET_INSUFFICIENT_DIAMONDS');
    expect(withdrawProblem(2999, configs[0], 0)).toBe('WITHDRAW_BELOW_MIN');
    expect([parseDiamonds('3000'), parseDiamonds(''), parseDiamonds('3e3'), parseDiamonds('-5'), parseDiamonds('1.5')]).toEqual([3000, 0, 0, 0, 0]);
    expect(exchangeCoins(0, configs[0])).toBe(0);
  });

  it('makes keys the server accepts, never the same twice', () => {
    const keys = Array.from({ length: 50 }, () => newIdempotencyKey('wd'));
    expect(new Set(keys).size).toBe(50);
    for (const key of keys) expect(key).toMatch(/^[A-Za-z0-9_.:-]{8,128}$/);
  });

  it('has the same copy keys in en, ar and tr and a plain sentence for every listed error', () => {
    for (const copy of [diamondCopy, withdrawalCopy]) {
      expect(shape(copy.ar)).toEqual(shape(copy.en));
      expect(shape(copy.tr)).toEqual(shape(copy.en));
    }
    for (const locale of ['en', 'ar', 'tr'] as const) {
      for (const code of ['WITHDRAW_BELOW_MIN', 'WITHDRAW_STEP_INVALID', 'WITHDRAW_ABOVE_MAX', 'WITHDRAWAL_WEEKLY_LIMIT', 'WALLET_DEBT_BLOCKED', 'DIAMOND_POLICY_CONFLICT']) {
        const text = diamondErrorText(locale, new Error(code), { min: '3,000', step: '3', max: '249,999', limit: '3' });
        expect(text).not.toBe(diamondCopy[locale].errors.FAILED);
        expect(text).not.toMatch(/[{}]|[A-Z]{3,}_/);
      }
      expect(diamondErrorText(locale, new Error('SOMETHING_NEW'))).toBe(diamondCopy[locale].errors.FAILED);
      // One coin balance: the copy never splits it.
      expect(JSON.stringify(diamondCopy[locale])).not.toMatch(/purchased|gifted|مشتراة|مهداة|satın alınan|hediye/i);
    }
  });
});
