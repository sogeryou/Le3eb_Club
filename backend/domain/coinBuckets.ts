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
  const gifted = Math.max(0, Math.min(wallet?.giftedBalance ?? 0, Math.max(balance, 0)));
  return { purchased: balance - gifted, gifted };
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

const COIN_TYPES = new Set<WalletTransaction['type']>(['RECHARGE', 'ORDER_HOLD', 'ORDER_RELEASE', 'ORDER_PAY', 'REFUND', 'ADMIN_ADJUST', 'GIFT_PAY']);

/**
 * Backfill for wallets written before the split (schema < 13).
 * Replays the coin ledger oldest-first with today's rules: recharges are purchased,
 * positive operator adjustments are gifted, spending takes gifted first, releases
 * and anything unexplained go to purchased. The result is clamped to the real
 * balance, so whatever the ledger cannot explain counts as purchased — the
 * outcome that can never clear coins a user paid for.
 */
export function inferGiftedFromLedger(balance: number, ledger: WalletTransaction[]): number {
  let split: CoinSplit = { purchased: 0, gifted: 0 };
  const entries = ledger.filter(t => COIN_TYPES.has(t.type) && t.currency !== 'DIAMOND' && Number.isFinite(t.amount) && !t.id.startsWith('tx_d_'))
    .sort((a, b) => a.timestamp - b.timestamp);
  for (const t of entries) {
    if (t.type === 'ORDER_PAY' && t.balanceSource === 'frozen') continue; // already taken by ORDER_HOLD
    if (t.amount >= 0) {
      if (t.type === 'ADMIN_ADJUST') split.gifted += t.amount;
      else split.purchased += t.amount;
    } else if (t.type === 'REFUND') {
      split.purchased += t.amount; // chargeback reverses a purchase
    } else {
      const take = debitSplit(split, -t.amount);
      split = applyDelta(split, take, -1);
    }
  }
  return Math.max(0, Math.min(split.gifted, Math.max(0, balance)));
}
