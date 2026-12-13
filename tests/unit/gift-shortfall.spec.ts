import { expect, it } from 'vitest';
import { giftShortfall } from '../../client/components/giftCopy';

it('omits the amount for an unknown balance or nonpositive shortfall', () => {
  for (const available of [undefined, NaN, Infinity, -1, 50, 60]) {
    expect(giftShortfall('en', 50, available)).toBeNull();
  }
});

it('uses the positive difference with locale-specific count forms', () => {
  expect(giftShortfall('en', 1, 0)).toEqual({ prefix: 'You need ', amount: 1, suffix: ' more coin' });
  expect(giftShortfall('en', 140, 50)).toEqual({ prefix: 'You need ', amount: 90, suffix: ' more coins' });
  expect(giftShortfall('tr', 2, 1)?.suffix).toBe(' jeton daha gerekiyor');
  expect(giftShortfall('tr', 140, 50)?.suffix).toBe(' jeton daha gerekiyor');
  expect(giftShortfall('ar', 51, 50)?.suffix).toBe(' عملة');
  expect(giftShortfall('ar', 52, 50)?.suffix).toBe(' من العملات');
  expect(giftShortfall('ar', 53, 50)?.suffix).toBe(' عملات');
  expect(giftShortfall('ar', 140, 50)?.suffix).toBe(' عملة');
});
