import { describe, expect, it } from 'vitest';
import { buildPlayerWork } from '../../backend/domain/playerWork.js';
import { workSummary, workPeriods } from '../../shared/playerWork.js';
import type { AppContext } from '../../backend/app/context.js';

const player = { id: 'player', userId: 'me' };
const midnight = Date.parse('2026-05-01T21:00:00Z');
const day = 86400000;
const now = midnight + 3600000;
const order = (id: string, at = now): AppContext['orders'][number] => ({
  id, companionId: player.id, userId: 'buyer', serviceName: 'Duo', serviceUnit: 'hour', quantity: 2,
  unitPrice: 50, totalPrice: 100, status: 'COMPLETED', createdAt: at, acceptedAt: at, completedAt: at,
});
const credit = (id: string, timestamp = now): AppContext['walletTransactions'][number] => ({
  id, userId: 'me', referenceId: id, timestamp, currency: 'DIAMOND', type: 'INCOME', amount: 38, description: 'Order income',
});

describe('private player work summary', () => {
  it('counts accepted and completed separately, with only posted order credits and no mixed units', () => {
    const result = buildPlayerWork({
      orders: [order('a'), { ...order('b'), serviceUnit: 'match', quantity: 4 },
        { ...order('c'), status: 'ACCEPTED', completedAt: undefined },
        { ...order('d'), status: 'CANCELLED' }, { ...order('e'), fundingStatus: 'RELEASED' },
        { ...order('f'), companionId: 'other' }],
      walletTransactions: ['a', 'c', 'd', 'e', 'f'].map(id => credit(id)).concat([
        { ...credit('a'), userId: 'other' }, { ...credit('b'), balanceEffect: 'NONE' },
        { ...credit('a'), currency: 'COIN' }, { ...credit('a'), gift: {} as NonNullable<ReturnType<typeof credit>['gift']> },
      ]),
    }, player, now);
    expect(workSummary(result, '1').totals).toEqual({ accepted: 3, completed: 2, hours: 2, matches: 4, diamonds: 38 });
    expect(result.todayByHour).toEqual([0, 38]);
  });
  it('uses inclusive Riyadh calendar days and the actual posting time', () => {
    const times = [midnight, midnight - 1, midnight - 6 * day, midnight - 7 * day, midnight - 29 * day, midnight - 29 * day - 1, now + 1];
    const result = buildPlayerWork({
      orders: times.map((t, i) => order(String(i), t)), walletTransactions: [credit('1', midnight)],
    }, player, now);
    expect(result.days.at(-1)?.date).toBe('2026-05-02');
    expect(workPeriods.map(p => workSummary(result, p).totals.completed)).toEqual([1, 3, 5]);
    expect(workSummary(result, '1').totals.diamonds).toBe(38);
    expect(workSummary(result, '7').points.at(-1)?.ratio).toBe(1);
  });
  it('returns a flat empty chart for a new account', () => {
    const result = buildPlayerWork({ orders: [], walletTransactions: [] }, player, now);
    expect(workSummary(result, '30').points.map(p => p.ratio)).toEqual(Array(30).fill(0));
  });
});

it('nets only approved order reversals on the original income day', () => {
  const reversal = { id: 'r', submittedBy: 'admin', createdAt: now, decidedAt: now, signature: 'test',
    kind: 'ORDER', status: 'APPROVED', userId: 'buyer', recipientId: 'me', sourceId: 'a', reason: 'refund',
    coinDelta: 10, diamondDelta: 0, returnedDiamonds: 7 } as const;
  const work = buildPlayerWork({ orders: [order('a', now - day)], walletTransactions: [credit('a', now - day)],
    financeReviews: [reversal, { ...reversal, status: 'VERIFY' }, { ...reversal, kind: 'GIFT' }] }, player, now);
  expect(work.days.slice(-2).map(d => d.diamonds)).toEqual([31,0]);
});
