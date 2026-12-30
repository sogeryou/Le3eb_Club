import { authUserOf } from '../domain/regionScope.js';
import { reportTime } from './adminReports.js';
import type express from 'express';
import type { AppContext } from '../app/context.js';
import { cursorPaginate, parseSortDir, sortByKey } from './listQuery.js';
import { ROLE_TEMPLATES, type AdminRoleTemplate } from '../domain/types.js';
import { sealedAuditIds } from '../domain/accountRetention.js';

/** Admin dashboard, role templates, audit logs and finance reconciliation. */
export function registerAdminAccessRoutes(app: express.Application, ctx: AppContext) {
  const {
    users,
    companions,
    orders,
    reviews,
    riskEvents,
    auditLogs,
    rechargeOrders,
    walletTransactions,
    persistState,
    authMiddleware,
    requireAdmin,
    sendError,
    toPublicUser,
    appendAuditLog,
  } = ctx;

  const logView = (req: express.Request, log: (typeof auditLogs)[number]) => {
    if (authUserOf(req)?.adminRoleTemplate !== 'CONTENT_ADMIN') return log;
    const { id, actorUserId, action, targetType, timestamp } = log;
    return { id, actorUserId, action, targetType, timestamp };
  };
  const superOnly: express.RequestHandler = (req, res, next) => {
    if (authUserOf(req)?.adminRoleTemplate !== 'SUPER_ADMIN') {
      return sendError(res, 403, 'ADMIN_SUPER_ADMIN_ONLY', 'Super admin required');
    }
    next();
  };
  // Entries sealed by the retention purge (closed accounts, older than a year) are for the highest admin role only.
  const readableAudit = (req: express.Request) => {
    if ((req as express.Request & { authUser?: { adminRoleTemplate?: string } }).authUser?.adminRoleTemplate === 'SUPER_ADMIN') return auditLogs;
    const sealed = sealedAuditIds(ctx);
    return sealed.size ? auditLogs.filter(log => !sealed.has(log.id)) : auditLogs;
  };

  app.get('/api/admin/dashboard', authMiddleware, requireAdmin(), (req, res) => {
    const me = authUserOf(req)!;
    if (me.adminRoleTemplate === 'CONTENT_ADMIN') {
      return res.json({
        me: { id: me.id, username: me.username, role: me.role, adminRoleTemplate: me.adminRoleTemplate, permissions: me.permissions },
        metrics: {
          companionsPending: companions.filter(c => c.status === 'PENDING' || c.status === 'PENDING_REVIEW').length,
          reviewsRejected: reviews.filter(review => review.status === 'REJECTED').length,
        },
        latestAuditLogs: readableAudit(req).slice(0, 30).map(log => logView(req, log)),
      });
    }
    const openRisks = riskEvents.filter(event => event.status === 'OPEN');
    const unresolvedDisputes = orders.filter(order => order.status === 'DISPUTED');
    const rechargePending = rechargeOrders.filter(order => order.status === 'PENDING');
    res.json({
      me: toPublicUser((req as any).authUser),
      metrics: {
        companionsPending: companions.filter(c => c.status === 'PENDING' || c.status === 'PENDING_REVIEW').length,
        ordersDisputed: unresolvedDisputes.length,
        reviewsRejected: reviews.filter(review => review.status === 'REJECTED').length,
        openRiskEvents: openRisks.length,
        rechargePending: rechargePending.length
      },
      latestAuditLogs: readableAudit(req).slice(0, 30)
    });
  });
  app.get('/api/admin/role-templates', authMiddleware, requireAdmin(), (req, res) => {
    res.json(ROLE_TEMPLATES);
  });
  app.post('/api/admin/users/:id/role-template', authMiddleware, requireAdmin(), superOnly, (req, res) => {
    const user = users.find(item => item.id === req.params.id);
    if (!user) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    if (user.role !== 'ADMIN') return sendError(res, 400, 'ADMIN_TARGET_NOT_ADMIN', 'Target user is not admin');
    const actor = authUserOf(req)!;
    if (actor.id === user.id) return sendError(res, 403, 'ADMIN_SELF_ROLE_CHANGE', 'Admins cannot change their own role');
    const roleTemplate = req.body?.roleTemplate as AdminRoleTemplate;
    if (typeof roleTemplate !== 'string' || !Object.hasOwn(ROLE_TEMPLATES, roleTemplate)) {
      return sendError(res, 400, 'ADMIN_ROLE_TEMPLATE_INVALID', 'Invalid roleTemplate');
    }
    user.adminRoleTemplate = roleTemplate;
    user.permissions = [...ROLE_TEMPLATES[roleTemplate]];
    appendAuditLog((req as any).authUserId, 'ADMIN_ROLE_TEMPLATE_UPDATE', 'finance', user.id, { roleTemplate });
    persistState();
    res.json(toPublicUser(user));
  });
  app.get('/api/admin/finance/reconciliation', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const txRecords = walletTransactions.filter(tx => tx.timestamp >= start && tx.timestamp <= end);
    const completedOrders = orders.filter(order => order.status === 'COMPLETED' && reportTime(order) >= start && reportTime(order) <= end);
    const successfulRecharges = rechargeOrders.filter(order => order.status === 'SUCCESS' && order.timestamp >= start && order.timestamp <= end);
    const totalRechargeUsd = successfulRecharges.reduce((sum, order) => sum + order.amount, 0);
    const totalOrderCoins = completedOrders.reduce((sum, order) => sum + order.totalPrice, 0);
    const totalRefundCoins = txRecords.filter(tx => tx.type === 'REFUND' || tx.type === 'STORE_REFUND').reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
    const storeOrders = new Set(auditLogs.filter(a => a.action === 'STORE_REFUND_RECOVERED').map(a => a.targetId));
    const totalStoreRefundCoins = txRecords.filter(tx => tx.type === 'STORE_REFUND' ||
      (tx.type === 'REFUND' && tx.referenceId && storeOrders.has(tx.referenceId))).reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
    const totalIncomeCoins = txRecords.filter(tx => tx.type === 'INCOME').reduce((sum, tx) => sum + tx.amount, 0);
    const debtSplits = Object.values(ctx.wallets).map(w => w.recoverableDebt ?? 0).filter(debt => debt > 0);
    const debtUsers = debtSplits.length;
    const totalDebtCoins = debtSplits.reduce((sum, debt) => sum + debt, 0);
    res.json({
      range: { start, end },
      summary: {
        totalRechargeUsd,
        totalOrderCoins,
        totalRefundCoins,
        totalStoreRefundCoins,
        totalIncomeCoins,
        debtUsers,
        totalDebtCoins,
      },
      records: txRecords.slice(0, 300)
    });
  });
  app.get('/api/admin/audit-logs', authMiddleware, requireAdmin(), (req, res) => {
    const action = String(req.query.action || '');
    const actorUserId = String(req.query.actorUserId || '');
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const sortBy = String(req.query.sortBy || 'timestamp') as 'timestamp' | 'action' | 'actorUserId' | 'targetType' | 'id';
    const sortDir = parseSortDir(req.query.sortDir);
    const filtered = readableAudit(req).filter(log => {
      const matchAction = !action || log.action === action;
      const matchActor = !actorUserId || log.actorUserId === actorUserId;
      const matchTime = log.timestamp >= start && log.timestamp <= end;
      return matchAction && matchActor && matchTime;
    });
    const sorted = sortByKey(filtered, sortBy, sortDir);
    res.json(cursorPaginate(sorted.map(log => logView(req, log)), req.query.page, req.query.pageSize, req.query.cursor));
  });
  app.get('/api/admin/audit-logs/report', authMiddleware, requireAdmin(), (req, res) => {
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const scoped = readableAudit(req).filter(log => log.timestamp >= start && log.timestamp <= end);
    const actorMap: Record<string, { actorUserId: string; actionCount: number; lastActionAt: number; actionTypes: Record<string, number> }> = {};
    scoped.forEach(log => {
      if (!actorMap[log.actorUserId]) {
        actorMap[log.actorUserId] = { actorUserId: log.actorUserId, actionCount: 0, lastActionAt: 0, actionTypes: {} };
      }
      const row = actorMap[log.actorUserId];
      row.actionCount += 1;
      row.lastActionAt = Math.max(row.lastActionAt, log.timestamp);
      row.actionTypes[log.action] = (row.actionTypes[log.action] || 0) + 1;
    });
    res.json({
      range: { start, end },
      totalLogs: scoped.length,
      actors: Object.values(actorMap).sort((a, b) => b.actionCount - a.actionCount)
    });
  });
  app.get('/api/admin/audit-logs/export', authMiddleware, requireAdmin(), superOnly, (req, res) => {
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const filtered = readableAudit(req).filter(log => log.timestamp >= start && log.timestamp <= end);
    const rows = [
      'id,actorUserId,action,targetType,targetId,timestamp,prevHash,hash',
      ...filtered.map(log =>
        [log.id, log.actorUserId, log.action, log.targetType, log.targetId, log.timestamp, log.prevHash, log.hash]
          .map(value => `"${String(value).replace(/"/g, '""')}"`)
          .join(',')
      )
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="audit-logs.csv"');
    res.send(rows.join('\n'));
  });
}
