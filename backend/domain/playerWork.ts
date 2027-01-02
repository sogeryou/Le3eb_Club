import type { AppContext } from '../app/context.js';
import type { PlayerWork, WorkDay } from '../../shared/playerWork.js';
import { normalizeServiceUnit } from '../../shared/serviceUnits.js';

const hour = 3_600_000;
const day = 24 * hour;
const offset = 3 * hour; // Riyadh, the platform's settlement timezone, has no daylight saving.

export function buildPlayerWork(ctx: Pick<AppContext, 'orders' | 'walletTransactions'> & Partial<Pick<AppContext, 'financeReviews' | 'ledgerState'>>,
  player: { id: string; userId: string }, now = Date.now()): PlayerWork {
  const today = Math.floor((now + offset) / day) * day - offset;
  const start = today - 29 * day;
  const days: WorkDay[] = Array.from({ length: 30 }, (_, index) => ({
    date: new Date(start + index * day + offset).toISOString().slice(0, 10),
    accepted: 0, completed: 0, hours: 0, matches: 0, diamonds: 0,
  }));
  const bucket = (time?: number) => time != null && time >= start && time <= now
    ? days[Math.floor((time - start) / day)] : undefined;
  const completed = new Set<string>();
  for (const order of ctx.orders) {
    if (order.companionId !== player.id || order.status === 'CANCELLED' || order.fundingStatus === 'RELEASED') continue;
    const accepted = bucket(order.acceptedAt);
    if (accepted) accepted.accepted++;
    if (order.status !== 'COMPLETED') continue;
    completed.add(order.id);
    const done = bucket(order.completedAt);
    if (!done) continue;
    done.completed++;
    if (normalizeServiceUnit(order.serviceUnit) === 'match') done.matches += order.quantity;
    else done.hours += order.quantity;
  }
  // Use posted wallet credits, never buyer prices or estimated settlement amounts.
  const todayByHour = Array<number>(Math.floor((now - today) / hour) + 1).fill(0);
  const reversed = new Map<string, number>();
  for (const row of ctx.financeReviews ?? []) {
    const order = row.kind === 'ORDER' || (row.kind === 'INCOME_RECOVER' &&
      ctx.ledgerState?.assetLots?.some(l => l.id === row.incomeLotId && l.sourceType === 'ORDER_INCOME'));
    if (order && row.status === 'APPROVED' && row.recipientId === player.userId && row.sourceId)
      reversed.set(row.sourceId, (reversed.get(row.sourceId) ?? 0) + (row.returnedDiamonds ?? 0));
  }
  for (const tx of ctx.walletTransactions) {
    const posted = bucket(tx.timestamp);
    if (!posted || tx.userId !== player.userId || tx.type !== 'INCOME' || tx.gift || tx.currency === 'COIN'
      || tx.balanceEffect === 'NONE' || !tx.referenceId || !completed.has(tx.referenceId) || !(tx.amount > 0)) continue;
    const net = Math.max(0, tx.amount - (reversed.get(tx.referenceId) ?? 0));
    posted.diamonds += net;
    if (tx.timestamp >= today) todayByHour[Math.floor((tx.timestamp - today) / hour)] += net;
  }
  return { days, todayByHour };
}
