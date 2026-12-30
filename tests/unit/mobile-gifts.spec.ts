import { expect, it } from 'vitest';
import { giftError, giftNeedsRefresh, giftQuantity, giftRequest, giftTotal, maxGifts } from '../../mobile/src/lib/gifts';
import { MAX_GIFTS } from '../../shared/gifts';

const rose = { id: 'rose', price: 5 };
it('keeps the quantity between 1 and the server ceiling', () => {
  expect(maxGifts).toBe(MAX_GIFTS);
  expect([0, -3, 1.9, 50, 500, NaN].map(giftQuantity)).toEqual([1, 1, 1, 50, 99, 1]);
});
it('totals in whole coins and sends the price the user saw', () => {
  expect(giftTotal(rose, 3)).toBe(15);
  expect(giftTotal(undefined, 3)).toBe(0);
  expect(giftRequest('r1', 'c1', rose, 200)).toEqual({ requestId: 'r1', companionId: 'c1', giftId: 'rose', quantity: 99, unitPrice: 5 });
});
it('explains refusals and refreshes after a price change', () => {
  expect(giftError(new Error('WALLET_INSUFFICIENT_BALANCE'))).toBe('mobile.insufficient');
  expect(giftError(new Error('GIFT_BLOCKED'))).toBe('mobile.giftBlocked');
  expect(giftError(new Error('nope'))).toBe('mobile.error');
  expect(giftNeedsRefresh(new Error('GIFT_CHANGED'))).toBe(true);
  expect(giftNeedsRefresh(new Error('GIFT_UNAVAILABLE'))).toBe(false);
});
