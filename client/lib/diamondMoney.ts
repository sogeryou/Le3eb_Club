import type { PublicMoneyPolicy } from '@shared/money';

/**
 * Client-side preview of the diamond rules in GET /api/money/policy. The server decides;
 * this only lets the sheets say what is wrong before a request is sent.
 */
type Rules = Pick<PublicMoneyPolicy, 'diamondsPerUsd' | 'withdrawMinUsd' | 'withdrawStepUsd' | 'withdrawPlatformFeeRate' |
  'maxWithdrawDiamonds' | 'exchangeDiamonds' | 'exchangeCoins'>;

// The policy holds dollar amounts with at most a few decimals; products are rounded to drop binary noise.
const clean = (value: number) => Math.round(value * 1e6) / 1e6;
const cents = (value: number) => Math.round(clean(value) * 100) / 100;

export function withdrawLimits(policy: Rules) {
  return {
    min: Math.ceil(clean(policy.withdrawMinUsd * policy.diamondsPerUsd)),
    step: clean(policy.withdrawStepUsd * policy.diamondsPerUsd),
    max: policy.maxWithdrawDiamonds,
  };
}

export type WithdrawProblem = 'WITHDRAW_AMOUNT_INVALID' | 'WITHDRAW_BELOW_MIN' | 'WITHDRAW_ABOVE_MAX' | 'WITHDRAW_STEP_INVALID' | 'WALLET_INSUFFICIENT_DIAMONDS';

/** Same order of checks as the server, then the balance. */
export function withdrawProblem(diamonds: number, policy: Rules, available: number): WithdrawProblem | null {
  const { min, step, max } = withdrawLimits(policy);
  if (!Number.isSafeInteger(diamonds) || diamonds <= 0) return 'WITHDRAW_AMOUNT_INVALID';
  if (diamonds < min) return 'WITHDRAW_BELOW_MIN';
  if (diamonds > max) return 'WITHDRAW_ABOVE_MAX';
  const steps = clean(diamonds / step);
  if (!(step > 0) || !Number.isInteger(steps)) return 'WITHDRAW_STEP_INVALID';
  if (diamonds > available) return 'WALLET_INSUFFICIENT_DIAMONDS';
  return null;
}

export function withdrawQuote(diamonds: number, policy: Rules) {
  const gross = diamonds / policy.diamondsPerUsd;
  const feeUsd = cents(gross * policy.withdrawPlatformFeeRate);
  return { grossUsd: cents(gross), feeUsd, payoutUsd: cents(gross - gross * policy.withdrawPlatformFeeRate) };
}

/** Coins for a diamond amount, rounded down as the server does. 0 when the amount is not exchangeable. */
export function exchangeCoins(diamonds: number, policy: Rules): number {
  if (!Number.isSafeInteger(diamonds) || diamonds < 1) return 0;
  const coins = Number(BigInt(diamonds) * BigInt(policy.exchangeCoins) / BigInt(policy.exchangeDiamonds));
  return Number.isSafeInteger(coins) ? coins : 0;
}

/** Digits only; an empty or non-numeric field reads as 0. */
export function parseDiamonds(text: string): number {
  return /^\d{1,15}$/.test(text.trim()) ? Number(text.trim()) : 0;
}

/** A fresh Idempotency-Key in the server's accepted alphabet. */
export function newIdempotencyKey(prefix: string): string {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}
