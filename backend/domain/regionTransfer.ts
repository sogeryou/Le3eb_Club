import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR } from '../../shared/agency.js';
import { hasAgencyTie } from './agencyRegion.js';
import type { AppContext } from '../app/context.js';
import type { Region } from '../../shared/regions.js';
import { conversion, prices } from '../policy/regionPrices.js';

type Context = Pick<AppContext, 'agencyState' | 'ledger' | 'ledgerState' | 'users' | 'companions' | 'orders' | 'wallets' | 'diamondWallets' |
  'walletTransactions' | 'withdrawalRequests' | 'rechargeOrders' | 'appendAuditLog' | 'getUserById'>;
type Input = { target: Region; reason: string };
const secret = randomBytes(32);

function inspect(ctx: Context, actor: string, id: string, input: Input, book: typeof prices) {
  const user = ctx.getUserById(id);
  if (!user) throw Error('REGION_USER_NOT_FOUND');
  if (actor === id || user.role === 'ADMIN') throw Error('REGION_REVIEW_FORBIDDEN');
  if (user.deletion || user.deletionReview) throw Error('REGION_DELETION_PENDING');
  // Both preview and confirmation read the live snapshot before touching assets.
  if (hasAgencyTie(ctx.agencyState, id)) throw Error(REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR);
  if (!user.region || user.region === input.target) throw Error('REGION_TARGET_INVALID');
  if (!input.reason.trim()) throw Error('REGION_REASON_REQUIRED');
  const companions = ctx.companions.filter(c => c.userId === id);
  const orders = ctx.orders.filter(o => o.userId === id || companions.some(c => c.id === o.companionId));
  const withdrawals = ctx.withdrawalRequests.filter(w => w.userId === id);
  const recharges = ctx.rechargeOrders.filter(r => r.userId === id);
  const accounts = ctx.ledger.readUserAccounts(id);
  if (orders.some(o => o.fundingStatus === 'HELD' || (o.status !== 'CANCELLED' && !(o.status === 'COMPLETED' && o.settlementDone))) ||
      withdrawals.some(w => w.status === 'PENDING') || recharges.some(r => ['PENDING','PAID'].includes(r.status)) ||
      accounts.frozenCoins || accounts.diamondFrozen) throw Error('REGION_ASSETS_PENDING');
  const coins = ctx.wallets[id]?.balance ?? 0;
  const diamonds = accounts.diamondAvailable;
  if (accounts.recoverableDebt || coins !== accounts.availableCoins || !Number.isSafeInteger(diamonds) || diamonds < 0 ||
      ctx.ledgerState.debtObligations?.some(d => d.userId === id && d.remainingAmount > 0)) throw Error('REGION_BALANCE_INVALID');
  const quote = { userId: id, ...input, from: user.region, coins, diamonds, ...conversion(coins, user.region, input.target, book) };
  return { user, companions, quote, revision: [user.regionRevision, companions, orders, withdrawals, recharges,
    ctx.wallets[id], ctx.diamondWallets[id], ctx.walletTransactions.filter(t => t.userId === id).map(t => t.id)] };
}

function sign(actor: string, snapshot: ReturnType<typeof inspect>, expiresAt: number) {
  return createHmac('sha256', secret).update(JSON.stringify([actor, snapshot.quote, snapshot.revision, expiresAt])).digest('hex');
}
export function previewTransfer(ctx: Context, actor: string, id: string, input: Input, now = Date.now(), book = prices) {
  const snapshot = inspect(ctx, actor, id, input, book);
  const expiresAt = now + 300000;
  return { ...snapshot.quote, expiresAt, token: sign(actor, snapshot, expiresAt) };
}
export function confirmTransfer(ctx: Context, actor: string, id: string,
  { target, reason, token, expiresAt }: Input & { token: string; expiresAt: number }, now = Date.now(), book = prices) {
  if (expiresAt <= now) throw Error('REGION_REQUEST_EXPIRED');
  const snapshot = inspect(ctx, actor, id, { target, reason }, book);
  if (token !== sign(actor, snapshot, expiresAt)) throw Error('REGION_ASSETS_CHANGED');
  const { user, quote, companions } = snapshot;
  const index = ctx.users.indexOf(user);
  const changes = companions.map(row => ({ row, i: ctx.companions.indexOf(row) }));
  const transferId = randomUUID();
  ctx.ledger.recordRegionClear({ userId: id, regionRequestId: transferId, targetCoins: quote.targetCoins,
    actorId: actor, timestamp: now }, {
    beforePersist() {
      ctx.users[index] = { ...user, region: target, regionReviewRequired: false, regionStreak: undefined,
        regionRevision: (user.regionRevision ?? 0) + 1 };
      for (const { row, i } of changes) ctx.companions[i] = { ...row, region: target, serviceLanguage: target, updatedAt: now };
      ctx.appendAuditLog(actor, 'REGION_TRANSFER', 'user', id, { ...quote, transferId, diamondsAfter: 0, executedAt: now });
    },
    rollbackExternal() {
      ctx.users[index] = user;
      for (const { row, i } of changes) ctx.companions[i] = row;
    },
  });
  return { ...quote, transferId, diamondsAfter: 0 };
}
