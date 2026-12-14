import type { Wallet } from '../../shared/types.js';

/** Legacy opening balances only. The total already includes gifts and refund debt. */
export type CoinSplit = { purchased: number; gifted: number };


export function coinSplit(wallet: Pick<Wallet, 'balance' | 'giftedBalance'> | undefined): CoinSplit {
  const balance = wallet?.balance ?? 0;
  const gifted = Math.max(0, wallet?.giftedBalance ?? 0);
  return { purchased: balance - gifted, gifted };
}

/** Positive amount owed in the purchased coin bucket after chargebacks (0 when purchased >= 0). */
export function purchasedDebt(split: CoinSplit): number {
  return split.purchased < 0 ? -split.purchased : 0;
}
