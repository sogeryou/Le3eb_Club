import { masked } from '../domain/payoutAccount.js';
import { adminRegionMatches, companionRegion } from "../domain/regionScope.js";
import type { Express } from 'express';
import type { AppContext } from '../app/context.js';
import { cursorPaginate, sortByKey } from './listQuery.js';
import { aggregateDashboardMetrics } from './ops.js';

export function createOrderEnricher(users: AppContext['users'], companions: AppContext['companions']) {
  return (o: AppContext['orders'][number]) => {
    const buyer = users.find(u => u.id === o.userId);
    const cp = companions.find(c => c.id === o.companionId);
    const cpUser = cp ? users.find(u => u.id === cp.userId) : undefined;
    return {
      ...o,
      buyerUsername: buyer?.username,
      companionGameName: cp?.gameName,
      companionUsername: cpUser?.username
    };
  };
}

export const reportTime = (o: AppContext['orders'][number]) => o.completedAt || o.updatedAt || o.createdAt;

export function registerAdminReportRoutes(
  app: Express,
  context: AppContext,
  enrichOrder: ReturnType<typeof createOrderEnricher>,
) {
  const {
    authMiddleware, requireAdmin, rechargeOrders, orders, wallets, diamondWallets,
    walletTransactions, exposureLogs, users, withdrawalRequests, companions, reviews,
    riskEvents, lifetimeRechargeUsdForUser,
  } = context;

  app.get('/api/admin/reports/overview', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const start = Number(req.query.start || Date.now() - 30 * 86400000);
    const end = Number(req.query.end || Date.now());
    const rechargesOk = rechargeOrders.filter(o => o.status === 'SUCCESS' && o.timestamp >= start && o.timestamp <= end);
    const rechargeUserIds = new Set(rechargesOk.map(o => o.userId));
    const orderPlacers = new Set(
      orders.filter(o => o.createdAt >= start && o.createdAt <= end).map(o => o.userId)
    );
    const completed = orders.filter(o => o.status === 'COMPLETED' && reportTime(o) >= start && reportTime(o) <= end);
    const platformFrozenCoins = orders.reduce((sum, order) => sum +
      (order.fundingStatus === 'HELD' ? order.totalPrice : 0), 0);
    const platformCoins = Object.values(wallets).reduce((sum, wallet) => sum + wallet.balance, platformFrozenCoins);
    const platformDiamonds = Object.values(diamondWallets).reduce((s, w) => s + w.balance, 0);
    const diamondIncome = walletTransactions
      .filter(t => t.timestamp >= start && t.timestamp <= end && t.type === 'INCOME' && typeof t.amount === 'number' && t.amount > 0)
      .reduce((s, t) => s + t.amount, 0);
    const metrics = aggregateDashboardMetrics(exposureLogs, walletTransactions, users, start, end);
    res.json({
      range: { start, end },
      totalRechargeUsd: rechargesOk.reduce((s, o) => s + o.amount, 0),
      rechargeUserCount: rechargeUserIds.size,
      orderPlacerCount: orderPlacers.size,
      completedOrderCount: completed.length,
      completedOrderCoins: completed.reduce((s, o) => s + o.totalPrice, 0),
      giftCoins: metrics.giftCoins,
      visitors: metrics.visitors,
      ctr: metrics.ctr,
      cvr: metrics.cvr,
      day1Retention: metrics.day1Retention,
      day7Retention: metrics.day7Retention,
      diamondIncomeApprox: diamondIncome,
      platformCoins,
      platformDiamonds
    });
  });

  app.get('/api/admin/reports/recharges', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const userId = String(req.query.userId || '');
    const filtered = rechargeOrders.filter(
      o => adminRegionMatches(req, context.getUserById(o.userId)?.region) && o.timestamp >= start && o.timestamp <= end && (!userId || o.userId === userId)
    );
    const enriched = filtered.map(o => ({
      ...o,
      username: users.find(u => u.id === o.userId)?.username
    }));
    const sorted = sortByKey(enriched, 'timestamp', 'desc');
    res.json(cursorPaginate(sorted, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.get('/api/admin/reports/orders', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const filtered = orders.filter(o => {
      const ts = reportTime(o);
      return ts >= start && ts <= end && adminRegionMatches(req, context.getUserById(o.userId)?.region);
    });
    const enriched = filtered.map(enrichOrder);
    const sorted = sortByKey(enriched, 'updatedAt', 'desc');
    res.json(cursorPaginate(sorted, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.get('/api/admin/reports/withdrawals', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const filtered = withdrawalRequests.filter(w => adminRegionMatches(req, context.getUserById(w.userId)?.region) && w.createdAt >= start && w.createdAt <= end);
    const enriched = filtered.map(w => ({
      ...masked(w),
      username: users.find(u => u.id === w.userId)?.username
    }));
    const sorted = sortByKey(enriched, 'createdAt', 'desc');
    res.json(cursorPaginate(sorted, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.get('/api/admin/reports/companions', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const rows = companions
      .filter(c => c.status === 'APPROVED' && adminRegionMatches(req, companionRegion(c, context.getUserById(c.userId))))
      .map(c => {
        const related = orders.filter(o => o.companionId === c.id);
        const completed = related.filter(o => o.status === 'COMPLETED' && reportTime(o) >= start && reportTime(o) <= end);
        const disputed = related.filter(o => o.status === 'DISPUTED' && reportTime(o) >= start && reportTime(o) <= end);
        const revs = reviews.filter(r => r.companionId === c.id && r.status === 'APPROVED');
        const avg = revs.length ? revs.reduce((s, r) => s + r.rating, 0) / revs.length : 0;
        const u = users.find(x => x.id === c.userId);
        const activeServices = (context.companionServices ?? []).filter(s => s.companionId === c.id && s.deletedAt === undefined);
        const approvedGames = (context.companionGames ?? []).filter(g => g.companionId === c.id && g.status === 'APPROVED');
        return {
          companionId: c.id,
          userId: c.userId,
          username: u?.username,
          gameName: c.gameName,
          gameCount: approvedGames.length || 1,
          serviceCount: activeServices.length || (c.services && c.services.length) || 1,
          completedOrders: completed.length,
          disputedOrders: disputed.length,
          ratingAvg: Math.round(avg * 100) / 100,
          ratingCount: revs.length,
          orderIncomeCoins: completed.reduce((s, o) => s + o.totalPrice, 0),
          giftIncomeCoins: 0,
          visitors: u?.followCount ?? 0
        };
      });
    res.json({ range: { start, end }, items: rows });
  });

  app.get('/api/admin/reports/recharge-risk', authMiddleware, requireAdmin('RISK_REVIEW'), (req, res) => {
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const scoped = riskEvents.filter(
      e => e.type === 'HIGH_FREQUENCY_RECHARGE' && e.createdAt >= start && e.createdAt <= end
    );
    const items = scoped.map(e => {
      const ro = rechargeOrders.find(o => o.id === e.relatedEntityId);
      const u = ro ? users.find(x => x.id === ro.userId) : undefined;
      const lifetime = ro ? lifetimeRechargeUsdForUser(ro.userId) : 0;
      return {
        riskEvent: e,
        recharge: ro || null,
        username: u?.username,
        lifetimeRechargeUsd: lifetime,
        triggerReason: ro?.riskReason || e.description
      };
    });
    res.json({ range: { start, end }, items });
  });
}
