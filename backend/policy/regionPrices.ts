import { z } from 'zod';
import type { Region } from '../../shared/regions.js';
import { makeMoneyConfig, moneyConfig, quoteRecharge, type MoneyConfig } from './moneyConfig.js';

// All prices are whole USD, just like the recharge API. Only pricing can vary.
const override = z.object({
  rechargeAmountsUsd: z.array(z.number()).optional(), coinsPerUsd: z.number().optional(),
  sandboxChannelFeeUsd: z.number().optional(),
}).strict().optional();
export function priceBook(raw: unknown, global = moneyConfig) {
  const overrides = z.object({ ar: override, tr: override, en: override }).strict().parse(raw);
  const { policyId: _, ...defaults } = global;
  const resolve = (region: Region) => overrides[region] ? makeMoneyConfig({ ...defaults, ...overrides[region] }) : global;
  return { ar: resolve('ar'), tr: resolve('tr'), en: resolve('en') };
}
export const prices = priceBook(JSON.parse(process.env.REGION_PRICES_JSON ?? '{}'));
export function lowestPackage(config: MoneyConfig) {
  const amount = Math.min(...config.rechargeAmountsUsd);
  const { coins } = quoteRecharge(config, amount);
  return { amount, coins, currency: 'USD', policyId: config.policyId };
}
export function conversion(coins: number, from: Region, target: Region, book = prices) {
  if (!Number.isSafeInteger(coins) || coins < 0) throw Error('REGION_BALANCE_INVALID');
  const source = lowestPackage(book[from]);
  const destination = lowestPackage(book[target]);
  const numerator = BigInt(source.amount) * BigInt(destination.coins);
  const denominator = BigInt(destination.amount) * BigInt(source.coins);
  const targetCoins = Number(BigInt(coins) * numerator / denominator);
  if (!Number.isSafeInteger(targetCoins)) throw Error('REGION_BALANCE_INVALID');
  return { source, destination, rate: numerator + '/' + denominator, targetCoins };
}
