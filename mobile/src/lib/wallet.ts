import type { WalletTransaction } from '../../../shared/types';
import type { MobileMessageKey } from '../../../shared/mobileMessages';
import { diamondCopy, fill, type DiamondErrorCode } from '../../../shared/diamondCopy';
import type { MobileLocale } from './locale';

/** GET /api/wallet/balance. `balance` is net coins; the diamond accounts are the live ones. */
export type WalletBalance = { balance: number; recoverableDebt?: number; diamondAvailable?: number; diamondFrozen?: number };
export type WalletTx = Pick<WalletTransaction, 'id' | 'type' | 'currency' | 'amount' | 'timestamp' | 'description' | 'remainingDebtAfter'> & { gift?: unknown };
export type WithdrawalStatus = 'PENDING' | 'APPROVED' | 'PAID' | 'REJECTED' | 'CANCELLED';
export type WithdrawalRow = { id: string; diamondAmount: number; payoutUsd: number; feeUsd: number; status: WithdrawalStatus; createdAt: number; adminNote?: string };
export type WithdrawalPage = { items: WithdrawalRow[]; nextCursor: string | null };
export type ExchangeReceipt = { diamonds: number; coins: number; repaidDebt: number };
export type Asset = 'coins' | 'diamonds';
export type TxFilter = 'all' | 'income' | 'expense';

/** Coins shown as spendable: none while a refund debt is outstanding, as on the web. */
export function walletDisplay(wallet?: WalletBalance | null) {
  const debt = wallet?.recoverableDebt ?? Math.max(0, -(wallet?.balance ?? 0));
  return { available: debt ? 0 : wallet?.balance ?? 0, debt, blocked: debt > 0 };
}
export const isDiamondTx = (tx: Pick<WalletTx, 'currency' | 'type'>) => tx.currency === 'DIAMOND' || tx.type === 'INCOME' || tx.type === 'WITHDRAW';
export function filterTransactions(rows: WalletTx[], asset: Asset, filter: TxFilter) {
  return rows.filter(tx => isDiamondTx(tx) === (asset === 'diamonds') && (filter === 'all' || (filter === 'income' ? tx.amount > 0 : tx.amount < 0)));
}
/** The line shown for a ledger entry. Server descriptions are internal English and are never shown. */
export function txLabelKey(tx: Pick<WalletTx, 'type' | 'currency' | 'description' | 'gift'>): MobileMessageKey {
  if (tx.gift) return tx.type === 'GIFT_PAY' ? 'mobile.tx.GIFT_PAY' : 'mobile.tx.GIFT_INCOME';
  if (tx.type === 'INCOME') return tx.description === 'Order income' ? 'mobile.tx.ORDER_INCOME' : 'mobile.tx.INCOME';
  if (tx.type === 'REGION_CLEAR') return tx.currency === 'DIAMOND' ? 'mobile.tx.REGION_CLEAR_DIAMOND' : 'mobile.tx.REGION_CLEAR';
  if (tx.type === 'ORDER_HOLD') return 'mobile.tx.ORDER_PAY';
  return `mobile.tx.${tx.type}`;
}
export function mergeWithdrawals(current: WithdrawalRow[], next: WithdrawalRow[]) {
  return [...current, ...next.filter(item => !current.some(row => row.id === item.id))];
}
/** The sentence for a diamond API error code; unknown codes get the general failure line. */
export function diamondError(locale: MobileLocale, error: unknown, vars: Record<string, string | number> = {}) {
  const code = typeof error === 'string' ? error : error instanceof Error ? error.message : '';
  const errors = diamondCopy[locale].errors;
  return fill(errors[code as DiamondErrorCode] ?? errors.FAILED, vars);
}
