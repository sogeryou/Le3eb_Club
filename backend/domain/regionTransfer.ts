import { createHash, randomUUID } from 'node:crypto';
import type { AppContext } from '../app/context.js';
import type { Region, RegionAssetSnapshot, RegionChangeRequest } from '../../shared/regions.js';

type TransferContext = Pick<AppContext, 'users' | 'companions' | 'orders' | 'wallets' | 'diamondWallets' |
  'walletTransactions' | 'withdrawalRequests' | 'rechargeOrders' | 'auditLogs' | 'persistState' | 'appendAuditLog' | 'getUserById'> & {
  regionRequests?: RegionChangeRequest[]; activeFinancialUsers?: Set<string>;
};
const fail = (code: string): never => { throw new Error(code); };
export function regionAssets(ctx: TransferContext, id: string): RegionAssetSnapshot {
  const companionIds = new Set(ctx.companions.filter(c => c.userId === id).map(c => c.id));
  const orders = ctx.orders.filter(o => o.userId === id || companionIds.has(o.companionId));
  const activeOrders = orders.filter(o => !['COMPLETED', 'CANCELLED'].includes(o.status)).map(o => o.id).sort();
  const unsettledOrders = orders.filter(o => o.status === 'COMPLETED' && o.settlementDone !== true).map(o => o.id).sort();
  const withdrawals = ctx.withdrawalRequests.filter(w => w.userId === id);
  const recharges = ctx.rechargeOrders.filter(r => r.userId === id);
  const coins = ctx.wallets[id]?.balance ?? 0;
  const diamonds = ctx.diamondWallets[id]?.balance ?? 0;
  const pendingWithdrawals = withdrawals.filter(w => w.status === 'PENDING').map(w => w.id).sort();
  const pendingRecharges = recharges.filter(r => r.status === 'PENDING').map(r => r.id).sort();
  const revision = createHash('sha256').update(JSON.stringify({ user: ctx.getUserById(id)?.regionRevision ?? 0,
    coins: ctx.wallets[id], diamonds: ctx.diamondWallets[id], orders, withdrawals, recharges,
    ledger: ctx.walletTransactions.filter(t => t.userId === id).map(t => t.id) })).digest('hex');
  return { coins, diamonds, activeOrders, unsettledOrders, pendingWithdrawals, pendingRecharges, revision };
}

export function submitRegionChange(ctx: TransferContext, userId: string, input: {
  target: Region; reason: string; waiveDiamonds: boolean; acknowledgedAssetLoss: true; expectedRevision: string;
}, now = Date.now()): RegionChangeRequest {
  const user = ctx.getUserById(userId) ?? fail('REGION_USER_NOT_FOUND');
  if (user.role === 'ADMIN' || user.region === input.target) fail('REGION_TARGET_INVALID');
  if (!input.reason.trim() || input.acknowledgedAssetLoss !== true) fail('REGION_CONSENT_REQUIRED');
  const snapshot = regionAssets(ctx, userId);
  if (snapshot.revision !== input.expectedRevision) fail('REGION_ASSETS_CHANGED');
  const requests = ctx.regionRequests ?? fail('REGION_STORAGE_UNAVAILABLE');
  if (requests.some(r => r.userId === userId && r.status === 'PENDING' && r.expiresAt > now)) fail('REGION_REQUEST_PENDING');
  const request: RegionChangeRequest = { ...input, id: randomUUID(), userId, from: user.region ?? null,
    snapshot, status: 'PENDING', createdAt: now, expiresAt: now + 7 * 86400000 };
  requests.push(request);
  try { ctx.persistState(); } catch (error) { requests.pop(); throw error; }
  return request;
}

/** No awaits or independently persisting wallet helpers inside this boundary. */
export function reviewRegionChange(ctx: TransferContext, requestId: string, actor: string, decision: 'APPROVE' | 'REJECT',
  reason: string, expectedRevision: string, now = Date.now()): RegionChangeRequest {
  if (!reason.trim()) fail('REGION_REASON_REQUIRED');
  const requests = ctx.regionRequests ?? fail('REGION_STORAGE_UNAVAILABLE');
  const index = requests.findIndex(r => r.id === requestId);
  const request = requests[index] ?? fail('REGION_REQUEST_NOT_FOUND');
  if (request.status !== 'PENDING') {
    if ((decision === 'APPROVE' && request.status === 'APPROVED') || (decision === 'REJECT' && request.status === 'REJECTED')) return request;
    fail('REGION_REQUEST_CLOSED');
  }
  if (request.expiresAt <= now) fail('REGION_REQUEST_EXPIRED');
  const user = ctx.getUserById(request.userId) ?? fail('REGION_USER_NOT_FOUND');
  const assets = regionAssets(ctx, user.id);
  if (decision === 'APPROVE') {
    if (actor === user.id || user.role === 'ADMIN') fail('REGION_REVIEW_FORBIDDEN');
    if ((user.region ?? null) !== request.from) fail('REGION_REQUEST_STALE');
    if (assets.revision !== expectedRevision || assets.revision !== request.snapshot.revision) fail('REGION_ASSETS_CHANGED');
    if (assets.activeOrders.length || assets.unsettledOrders.length || assets.pendingWithdrawals.length || assets.pendingRecharges.length || ctx.activeFinancialUsers?.has(user.id)) fail('REGION_ASSETS_PENDING');
    if (!Number.isSafeInteger(assets.coins) || assets.coins < 0 || !Number.isSafeInteger(assets.diamonds) || assets.diamonds < 0) fail('REGION_BALANCE_INVALID');
    if (assets.diamonds > 0 && !request.waiveDiamonds) fail('REGION_DIAMONDS_REQUIRE_WAIVER');
  }
  const userIndex = ctx.users.indexOf(user);
  const previousCoins = ctx.wallets[user.id]; const previousDiamonds = ctx.diamondWallets[user.id];
  const companionChanges = ctx.companions.flatMap((row, i) => row.userId === user.id ? [{ row, i }] : []);
  const audits = ctx.auditLogs.length; const ledger = ctx.walletTransactions.length;
  const updated: RegionChangeRequest = { ...request, status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', reviewedAt: now, reviewedBy: actor, reviewReason: reason };
  requests[index] = updated;
  try {
    if (decision === 'APPROVE') {
      ctx.users[userIndex] = { ...user, region: request.target, regionRevision: (user.regionRevision ?? 0) + 1,
        regionReviewRequired: false, regionStreak: undefined };
      for (const { row, i } of companionChanges) ctx.companions[i] = { ...row, region: request.target, updatedAt: now };
      ctx.wallets[user.id] = { userId: user.id, balance: 0, lastUpdated: now };
      ctx.diamondWallets[user.id] = { userId: user.id, balance: 0, lastUpdated: now };
      for (const [currency, amount] of [['COIN', assets.coins], ['DIAMOND', assets.diamonds]] as const) {
        ctx.walletTransactions.unshift({ id: randomUUID(), userId: user.id, type: 'REGION_CLEAR', currency,
          amount: -amount, balanceAfter: 0, referenceId: request.id, timestamp: now, description: '改区清空' });
      }
    }
    ctx.appendAuditLog(actor, 'REGION_CHANGE_' + decision, 'user', user.id,
      { requestId, from: request.from, target: request.target, reason, waiveDiamonds: request.waiveDiamonds, assets });
    ctx.persistState();
  } catch (error) {
    requests[index] = request; ctx.users[userIndex] = user;
    if (previousCoins) ctx.wallets[user.id] = previousCoins; else delete ctx.wallets[user.id];
    if (previousDiamonds) ctx.diamondWallets[user.id] = previousDiamonds; else delete ctx.diamondWallets[user.id];
    for (const { row, i } of companionChanges) ctx.companions[i] = row;
    ctx.auditLogs.splice(0, ctx.auditLogs.length - audits); ctx.walletTransactions.splice(0, ctx.walletTransactions.length - ledger);
    throw error;
  }
  return updated;
}
