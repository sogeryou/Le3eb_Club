import { z } from 'zod';
import type { RechargeOrder } from '../../shared/types.js';
import type { LedgerStateSlice } from './assetLedger.js';

const positive = z.number().int().positive().safe();
const region = z.enum(['ar', 'tr', 'en']);
const price = z.object({ amount: positive, coins: positive, currency: z.literal('USD') });
const transfer = z.object({
  userId: z.string(), transferId: z.string().min(1), from: region, target: region, executedAt: positive,
  coins: positive.or(z.literal(0)), targetCoins: positive.or(z.literal(0)),
  rate: z.string(), source: price, destination: price,
});

// Undefined means the locked history cannot prove an amount. Never substitute today's prices.
export function refundConversion(state: LedgerStateSlice, order: RechargeOrder, now: number) {
  const user = state.users.find(u => u.id === order.userId);
  if (!user?.region || user.deletion?.anonymizedAt || state.rechargeOrders.filter(r => r.id === order.id).length !== 1) return;
  const entries = (state.assetLedgerEntries ?? []).filter(e => e.userId === user.id);
  const credits = entries.filter(e => e.category === 'RECHARGE' && e.referenceId === order.id);
  const credit = credits[0];
  const lots = state.assetLots?.filter(l => l.userId === user.id && l.sourceType === 'RECHARGE' && l.sourceRefId === order.id);
  if (credits.length !== 1 || credit.balanceEffect !== 'POSTED' || credit.currency !== 'COIN' ||
      credit.referenceType !== 'RECHARGE' || credit.deltas.COIN_AVAILABLE !== order.coins ||
      !positive.safeParse(order.coins).success || !positive.safeParse(credit.timestamp).success || credit.timestamp > now ||
      lots?.length !== 1 || lots[0].originLedgerEntryId !== credit.id || lots[0].initialAmount !== order.coins || lots[0].refundedAt != null) return;

  const logs = state.auditLogs.filter(a => a.targetType === 'user' && a.targetId === user.id);
  const placements = logs.filter(a => a.action === 'REGION_PLACE');
  const moves = logs.filter(a => a.action === 'REGION_TRANSFER').map(a => transfer.safeParse(a.metadata));
  const revision = moves.length + placements.length + (user.regionDecision?.source === 'migration' ? 1 : 0);
  if (placements.some(a => !region.safeParse(a.metadata?.region).success || a.timestamp >= credit.timestamp)) return;
  if (placements.length > 1 || (user.regionRevision ?? 0) !== revision || moves.some(m => !m.success)) return;
  const history = moves.map(m => m.data!).sort((a, b) => a.executedAt - b.executedAt);
  const clears = entries.filter(e => e.category === 'REGION_CLEAR');
  const ids = new Set<string>();
  const steps = [];
  let amount = order.coins;
  let current = placements[0]?.metadata?.region ?? user.regionDecision?.region;
  let previous = 0;
  for (const move of history) {
    const { transferId, from, target, executedAt, source, destination, rate } = move;
    if (ids.has(transferId) || move.userId !== user.id || from === target || (current && current !== from) ||
        executedAt <= previous || executedAt === credit.timestamp || executedAt > now) return;
    ids.add(transferId);
    current = target;
    previous = executedAt;
    const num = BigInt(source.amount) * BigInt(destination.coins);
    const den = BigInt(destination.amount) * BigInt(source.coins);
    if (rate !== num + '/' + den || BigInt(move.coins) * num / den !== BigInt(move.targetCoins)) return;
    const delta = move.targetCoins - move.coins;
    const changes = clears.filter(e => e.referenceId === transferId && e.currency === 'COIN');
    if (changes.length !== (delta ? 1 : 0) || (delta && (changes[0].deltas.COIN_AVAILABLE !== delta ||
        changes[0].timestamp !== executedAt || (changes[0].seq > credit.seq) !== (executedAt > credit.timestamp)))) return;
    if (executedAt < credit.timestamp) continue;
    const before = amount;
    amount = Number(BigInt(before) * num / den);
    if (!Number.isSafeInteger(amount)) return;
    steps.push({ transferId, from, target, executedAt, rate, before, after: amount });
  }
  if ((current && current !== user.region) || clears.some(e => !ids.has(e.referenceId))) return;
  return { creditId: credit.id, creditedAt: credit.timestamp, originalCoins: order.coins, region: user.region, steps, amount };
}
