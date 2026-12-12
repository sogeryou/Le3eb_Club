import { expect, it } from 'vitest';
import { coinSplit, debitSplit, applyDelta, purchasedDebt, hasPurchasedDebt } from '../../backend/domain/coinBuckets.js';
import { defaultState, migrateState } from '../../backend/state/jsonState.js';
import { formatPurchasedDebtNotice, walletDisplayState } from '../../client/components/RegionChangePanel.js';

it('spends gifts first, preserves purchases, and refunds the original split', () => {
  const current = { purchased: 70, gifted: 30 };
  const debit = debitSplit(current, 45);
  expect(debit).toEqual({ purchased: 15, gifted: 30 });
  const spent = applyDelta(current, debit, -1);
  expect(spent).toEqual({ purchased: 55, gifted: 0 });
  expect(applyDelta(spent, debit, 1)).toEqual(current);
});
it('treats every unknown old balance as purchased, including ambiguous historical adjustments', () => {
  const old = defaultState(); old.schemaVersion = 12;
  old.wallets.u = { userId: 'u', balance: 100, lastUpdated: 1 };
  old.walletTransactions.push({ id: 'legacy-adjustment', userId: 'u', type: 'ADMIN_ADJUST', amount: 100, timestamp: 1, description: 'Unknown old provenance' });
  expect(coinSplit(migrateState(old).wallets.u)).toEqual({ purchased: 100, gifted: 0 });
});
it('preserves purchase debt after a chargeback instead of silently converting gifts into purchases', () => {
  const wallet = { balance: 10, giftedBalance: 30 };
  const split = coinSplit(wallet);
  expect(split).toEqual({ purchased: -20, gifted: 30 });
  expect(purchasedDebt(split)).toBe(20);
  expect(hasPurchasedDebt(wallet)).toBe(true);
  expect(purchasedDebt({ purchased: 0, gifted: 30 })).toBe(0);
  expect(hasPurchasedDebt({ balance: 30, giftedBalance: 30 })).toBe(false);
});

it('shows 0 available coins and localized refund-debt notices in en/ar/tr when purchased balance is negative', () => {
  expect(walletDisplayState({ balance: 16, giftedBalance: 30 })).toEqual({
    available: 0, purchased: -14, gifted: 30, debt: 14, blocked: true,
  });
  expect(walletDisplayState({ balance: 100, giftedBalance: 30 })).toEqual({
    available: 100, purchased: 70, gifted: 30, debt: 0, blocked: false,
  });
  for (const [locale, expected] of [
    ['en', 'short by 14'],
    ['ar', '14'],
    ['tr', 'satın alınan jeton bakiyenizde 14 açık'],
  ] as const) {
    const notice = formatPurchasedDebtNotice(locale, 14);
    expect(notice).toContain(expected);
    expect(notice).not.toContain('WALLET_PURCHASED_DEBT_BLOCKED');
    if (locale === 'tr') {
      expect(notice).not.toMatch(/altın/i);
    }
  }
});
