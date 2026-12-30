import { describe, expect, it } from 'vitest';
import { diamondError, filterTransactions, isDiamondTx, mergeWithdrawals, txLabelKey, walletDisplay, type WalletTx, type WithdrawalRow } from '../../mobile/src/lib/wallet';
import { mobileMessages } from '../../shared/mobileMessages';

const tx = (id: string, type: WalletTx['type'], amount: number, extra: Partial<WalletTx> = {}): WalletTx =>
  ({ id, type, amount, timestamp: 1, description: '', ...extra });

describe('mobile wallet', () => {
  it('shows no spendable coins while a refund debt is outstanding', () => {
    expect(walletDisplay({ balance: 120 })).toEqual({ available: 120, debt: 0, blocked: false });
    expect(walletDisplay({ balance: -30, recoverableDebt: 30 })).toEqual({ available: 0, debt: 30, blocked: true });
    expect(walletDisplay({ balance: -30 })).toEqual({ available: 0, debt: 30, blocked: true });
    expect(walletDisplay(undefined)).toEqual({ available: 0, debt: 0, blocked: false });
  });

  it('splits history into coins and diamonds and filters by direction', () => {
    const rows = [tx('a', 'RECHARGE', 100), tx('b', 'ORDER_PAY', -14), tx('c', 'INCOME', 140), tx('d', 'WITHDRAW', -2000),
      tx('e', 'EXCHANGE', -100, { currency: 'DIAMOND' }), tx('f', 'EXCHANGE', 10, { currency: 'COIN' })];
    expect(rows.filter(isDiamondTx).map(row => row.id)).toEqual(['c', 'd', 'e']);
    expect(filterTransactions(rows, 'coins', 'all').map(row => row.id)).toEqual(['a', 'b', 'f']);
    expect(filterTransactions(rows, 'coins', 'expense').map(row => row.id)).toEqual(['b']);
    expect(filterTransactions(rows, 'diamonds', 'income').map(row => row.id)).toEqual(['c']);
  });

  it('labels every ledger type in all three languages', () => {
    const types: WalletTx['type'][] = ['RECHARGE', 'DEBT_REPAY', 'ORDER_HOLD', 'ORDER_RELEASE', 'ORDER_PAY', 'REFUND', 'REWARD_GRANT', 'ADMIN_ADJUST',
      'EXCHANGE', 'WITHDRAW', 'INCOME', 'GIFT_PAY', 'REGION_CLEAR', 'ACCOUNT_FORFEIT', 'STORE_REFUND'];
    for (const type of types) for (const locale of ['en', 'ar', 'tr'] as const) expect(mobileMessages[locale][txLabelKey(tx('x', type, 1))]).toBeTruthy();
    expect(txLabelKey(tx('x', 'INCOME', 1, { description: 'Order income' }))).toBe('mobile.tx.ORDER_INCOME');
    expect(txLabelKey(tx('x', 'INCOME', 1, { gift: {} }))).toBe('mobile.tx.GIFT_INCOME');
    expect(txLabelKey(tx('x', 'GIFT_PAY', -1, { gift: {} }))).toBe('mobile.tx.GIFT_PAY');
    expect(txLabelKey(tx('x', 'REGION_CLEAR', -1, { currency: 'DIAMOND' }))).toBe('mobile.tx.REGION_CLEAR_DIAMOND');
  });

  it('appends a page of withdrawals without repeating a request', () => {
    const row = (id: string): WithdrawalRow => ({ id, diamondAmount: 2000, payoutUsd: 20, feeUsd: 0, status: 'PENDING', createdAt: 1 });
    expect(mergeWithdrawals([row('a'), row('b')], [row('b'), row('c')]).map(item => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('turns API codes into sentences and never shows the code', () => {
    expect(diamondError('en', new Error('WITHDRAW_BELOW_MIN'), { min: '2,000' })).toBe('The minimum withdrawal is 2,000 diamonds.');
    expect(diamondError('tr', 'WALLET_INSUFFICIENT_DIAMONDS')).toBe('Yeterli elmasınız yok.');
    expect(diamondError('ar', new Error('SOMETHING_NEW'))).toBe('حدث خطأ. حاول مرة أخرى.');
  });
});
