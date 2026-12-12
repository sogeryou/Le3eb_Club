import type { Wallet, WalletTransaction } from '../../shared/types.js';

/**
 * Coins live in two buckets inside one wallet:
 *   purchased = real recharges / store purchases (kept when a user changes region)
 *   gifted    = campaigns, compensation, operator grants, sign-up rewards (cleared on region change)
 *
 * Storage keeps `balance` as the total so every existing reader stays correct;
 * `giftedBalance` is the gifted part and purchased is always `balance - giftedBalance`.
 * A wallet without `giftedBalance` is entirely purchased, which is also what a
 * rollback to the single-balance format produces.
 */
export type CoinSplit = { purchased: number; gifted: number };
export type CoinBucket = 'PURCHASED' | 'GIFTED';

export function coinSplit(wallet: Pick<Wallet, 'balance' | 'giftedBalance'> | undefined): CoinSplit {
  const balance = wallet?.balance ?? 0;
  const gifted = Math.max(0, wallet?.giftedBalance ?? 0);
  return { purchased: balance - gifted, gifted };
}

/** Positive amount owed in the purchased coin bucket after chargebacks (0 when purchased >= 0). */
export function purchasedDebt(split: CoinSplit): number {
  return split.purchased < 0 ? -split.purchased : 0;
}

export function hasPurchasedDebt(wallet: Pick<Wallet, 'balance' | 'giftedBalance'> | undefined): boolean {
  return coinSplit(wallet).purchased < 0;
}

export function walletFrom(userId: string, split: CoinSplit, now: number, previous?: Wallet): Wallet {
  const next: Wallet = { ...(previous ?? {}), userId, balance: split.purchased + split.gifted, lastUpdated: now };
  if (split.gifted > 0) next.giftedBalance = split.gifted;
  else delete next.giftedBalance;
  return next;
}

/** Spend gifted coins first, then purchased (industry convention; also limits region-change disputes). */
export function debitSplit(current: CoinSplit, amount: number): CoinSplit {
  const fromGifted = Math.min(current.gifted, Math.max(0, amount));
  return { gifted: fromGifted, purchased: amount - fromGifted };
}

export function applyDelta(current: CoinSplit, delta: CoinSplit, sign: 1 | -1): CoinSplit {
  return { purchased: current.purchased + sign * delta.purchased, gifted: current.gifted + sign * delta.gifted };
}

/** Ledger annotation: the signed part of `amount` that moved through the gifted bucket. */
export function ledgerBuckets(signedGifted: number, after: CoinSplit): Pick<WalletTransaction, 'giftedAmount' | 'giftedBalanceAfter'> {
  return { giftedAmount: signedGifted, giftedBalanceAfter: after.gifted };
}
