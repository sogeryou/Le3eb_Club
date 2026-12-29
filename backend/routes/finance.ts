import { registerDiamondRoutes } from './diamonds.js';
import { frozenCoinsFor } from '../domain/orderFunding.js';
import type express from 'express';
import { z } from 'zod';
import type { RechargeOrder } from '../../shared/types.js';
import type { AppContext } from '../app/context.js';
import { getPaymentVerifier, verifyPaymentIdempotent } from '../payments/verifier.js';
import type { ModerationReport } from '../domain/types.js';
import {
  reportAttachmentConflict,
  reportAttachmentsInputSchema,
  serializeModerationReport,
  verifyReportAttachmentInputs,
} from '../domain/moderation.js';
import { loadEnv } from '../config/env.js';
import { prices } from "../policy/regionPrices.js";
import { buildRechargePackages, withDiamondRules, moneyConfig as globalConfig, moneySnapshot, quoteRecharge } from '../policy/moneyConfig.js';
import { recoverPurchase, recordStoreRefund, type ExecutedStoreRefund } from '../domain/storeRefund.js';

const StoreRefundSchema = z.object({
  transactionId: z.string().trim().min(1).max(128),
  channel: z.enum(['GOOGLE_PAY', 'APPLE_PAY']),
  eventId: z.string().trim().min(1).max(128),
  executed: z.literal(true), fullRefund: z.literal(true),
}).strict();

export function registerFinanceRoutes(app: express.Application, ctx: AppContext) {
  const sandboxEnabled = () => loadEnv().NODE_ENV !== 'production' && loadEnv().PAYMENT_PROVIDER === 'sandbox';
  const verificationLocks = new Set<string>();
  const {
    authMiddleware,
    requireAdmin,

    rechargeOrders,
    dailyRechargeLimits,
    maxDailyRecharge,
    walletTransactions,
    moderationReports,
    persistState,
    sendError,
    getUserById,
    getBanError,
    getWallet,
    ledger,
    appendAuditLog,
    createRiskEvent,
  } = ctx;

  const optionalAuth: express.RequestHandler = (req, res, next) => req.headers.authorization?.startsWith('Bearer ') ? authMiddleware(req, res, next) : next();
  const pricing = (req: express.Request) => {
    const id = (req as express.Request & { authUserId?: string }).authUserId;
    const region = id ? getUserById(id)?.region : undefined;
    return withDiamondRules(region ? prices[region] : globalConfig, ctx.diamondPolicies[0]?.rules);
  };
  app.get('/api/recharge/packages', optionalAuth, (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const moneyConfig = pricing(req);
    const rechargePackages = buildRechargePackages(moneyConfig);
    res.json(rechargePackages.map(pkg => ({ ...pkg, ...quoteRecharge(moneyConfig, pkg.amount), sandboxOnly: true })));
  });

  app.get('/api/money/policy', optionalAuth, (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const moneyConfig = pricing(req);
    res.json({ ...moneySnapshot(moneyConfig), rechargeMode: sandboxEnabled() ? 'sandbox' : 'unavailable',
      withdrawalsEnabled: true, exchangeEnabled: true, maxWithdrawDiamonds: moneyConfig.maxWithdrawDiamonds,
      withdrawWeeklyLimit: moneyConfig.withdrawWeeklyLimit });
  });

  app.post('/api/recharge/create', authMiddleware, (req, res) => {
    if (!sandboxEnabled()) return sendError(res, 503, 'REAL_RECHARGE_UNAVAILABLE', 'Real payment integration is not available');
    const authUserId = (req as any).authUserId as string;
    const { userId: requestedUserId, packageId, paymentMethod } = req.body;
    const userId = authUserId;
    if (requestedUserId && requestedUserId !== authUserId) {
      return sendError(res, 403, 'RECHARGE_USER_MISMATCH', 'User mismatch');
    }
    const moneyConfig = pricing(req);
    const pkg = buildRechargePackages(moneyConfig).find(p => p.id === packageId);

    if (!pkg) return sendError(res, 400, 'RECHARGE_PACKAGE_INVALID', 'Invalid package');
    if (req.body?.policyId !== moneyConfig.policyId) return sendError(res, 409, 'RECHARGE_QUOTE_EXPIRED', 'Refresh the recharge quote');
    if (paymentMethod !== 'GOOGLE_PAY' && paymentMethod !== 'APPLE_PAY') return sendError(res, 400, 'RECHARGE_METHOD_INVALID', 'Invalid payment method');
    const quote = quoteRecharge(moneyConfig, pkg.amount);
    const ru = getUserById(userId);
    if (!ru) return sendError(res, 404, 'RECHARGE_USER_NOT_FOUND', 'User not found');
    const rban = getBanError(ru, 'RECHARGE');
    if (rban) return sendError(res, 403, 'RECHARGE_ACTION_BLOCKED', rban);

    const today = new Date().setHours(0, 0, 0, 0);
    if (!dailyRechargeLimits[userId] || dailyRechargeLimits[userId].lastReset !== today) {
      dailyRechargeLimits[userId] = { amount: 0, lastReset: today };
      persistState();
    }

    if (dailyRechargeLimits[userId].amount + pkg.amount > maxDailyRecharge) {
      return sendError(res, 403, 'RECHARGE_DAILY_LIMIT_EXCEEDED', 'Daily recharge limit exceeded', { riskFlag: true });
    }

    const order: RechargeOrder = {
      id: `order_${Math.random().toString(36).substr(2, 9)}`,
      userId,
      packageId,
      ...quote,
      sandboxOnly: true,
      paymentMethod,
      status: 'PENDING',
      timestamp: Date.now()
    };

    rechargeOrders.push(order);
    persistState();
    res.json(order);
  });

  app.post('/api/recharge/verify', authMiddleware, async (req, res) => {
    const authUserId = (req as any).authUserId as string;
    const { orderId, transactionId, status } = req.body;
    const order = rechargeOrders.find(o => o.id === orderId);

    if (!order) return sendError(res, 404, 'RECHARGE_ORDER_NOT_FOUND', 'Order not found');
    if (order.userId !== authUserId) return sendError(res, 403, 'RECHARGE_VERIFY_FORBIDDEN', 'Forbidden');

    if (order.status === 'SUCCESS') {
      return res.json({ status: 'SUCCESS', alreadyProcessed: true });
    }

    if (!sandboxEnabled()) return sendError(res, 503, 'REAL_RECHARGE_UNAVAILABLE', 'Real payment integration is not available');
    if (order.sandboxOnly !== true) return sendError(res, 503, 'LEGACY_RECHARGE_REQUIRES_RECONCILIATION', 'Legacy recharge records require a separately reviewed reconciliation process');
    if (!['SUCCESS', 'FAILED'].includes(status) || typeof transactionId !== 'string' || !transactionId.trim() || transactionId.length > 128) {
      return sendError(res, 400, 'RECHARGE_VERIFICATION_INVALID', 'Invalid transaction or status');
    }
    if (order.status !== 'PENDING') return sendError(res, 409, 'RECHARGE_ORDER_CLOSED', 'Recharge order is not pending');
    if (rechargeOrders.some(o => o.id !== order.id && o.transactionId === transactionId && ['SUCCESS', 'REFUNDED'].includes(o.status))) {
      return sendError(res, 409, 'RECHARGE_TRANSACTION_USED', 'Transaction already credited');
    }
    if (verificationLocks.has(order.id) || verificationLocks.has(transactionId)) return sendError(res, 409, 'RECHARGE_VERIFICATION_BUSY', 'Verification already in progress');
    verificationLocks.add(order.id);
    verificationLocks.add(transactionId);
    try {

    const previousOrder = { ...order };

    if (status === 'SUCCESS') {
      const verifier = getPaymentVerifier();
      const receipt = String(req.body?.receipt || 'sandbox-ok');
      const verified = await verifyPaymentIdempotent(verifier, {
        receipt,
        productId: order.packageId,
        transactionId: String(transactionId || order.id),
      });
      if (!verified.valid || verified.revoked || verified.transactionId !== transactionId) {
        return sendError(res, 402, 'PAYMENT_NOT_VERIFIED', 'Payment verification failed');
      }
      const recentOrders = rechargeOrders.filter(o =>
        o.userId === order.userId &&
        o.status === 'SUCCESS' &&
        o.timestamp > Date.now() - 5 * 60 * 1000
      );

      if (recentOrders.length > 3) {
        order.status = 'PENDING';
        order.transactionId = transactionId;
        order.riskFlag = true;
        order.riskReason = 'High frequency recharge';
        createRiskEvent('HIGH_FREQUENCY_RECHARGE', order.id, 'HIGH', 'Recharge held due to high frequency in short window');
        persistState();
        return res.json({ status: 'PENDING', message: 'Order held for review' });
      }

      const limit = dailyRechargeLimits[order.userId];
      const oldAmount = limit?.amount;
      ledger.recordRecharge({ userId: order.userId, amount: order.coins, rechargeOrderId: order.id,
        description: `Recharge: ${order.amount} USD` }, {
        beforePersist() {
          order.status = 'SUCCESS';
          order.transactionId = transactionId;
          if (limit) limit.amount += order.amount;
        },
        rollbackExternal() {
          delete order.transactionId;
          Object.assign(order, previousOrder);
          if (limit) limit.amount = oldAmount;
        },
      });

      res.json({ status: 'SUCCESS', coins: order.coins });
    } else {
      order.status = 'FAILED';
      order.transactionId = transactionId;
      persistState();
      res.json({ status: 'FAILED' });
    }
    } catch {
      return sendError(res, 503, 'RECHARGE_VERIFICATION_FAILED', 'Unable to verify or save recharge');
    } finally {
      verificationLocks.delete(order.id);
      verificationLocks.delete(transactionId);
    }
  });

  app.get('/api/wallet/balance', authMiddleware, (req, res) => {
    const userId = (req as any).authUserId as string;
    const wallet = getWallet(userId);
    const accounts = ledger.readUserAccounts(userId);
    res.json({
      userId, balance: wallet.balance, lastUpdated: wallet.lastUpdated, ...accounts,
      spendingBlockedByDebt: accounts.recoverableDebt > 0,
      frozenCoins: frozenCoinsFor(ctx.orders, userId),
    });
  });

  app.get('/api/wallet/transactions', authMiddleware, (req, res) => {
    const userId = (req as any).authUserId as string;
    const disputeRefunds = new Set(ctx.orders.filter(order =>
      order.userId === userId &&
      order.status === 'CANCELLED' &&
      order.cancellationReason === 'ADMIN_CANCELLED' &&
      (order.serviceDisputedAt !== undefined || order.startException || order.disputeReason),
    ).map(order => order.id));
    const txs = walletTransactions.filter(entry => {
      if (entry.userId !== userId || entry.type === 'ORDER_HOLD') return false;
      if (entry.type === 'ORDER_RELEASE') {
        return entry.amount > 0 && !!entry.referenceId && disputeRefunds.has(entry.referenceId);
      }
      return entry.type !== 'ORDER_PAY' || entry.amount < 0;
    });
    const query = z.object({
      cursor: z.coerce.number().int().nonnegative().default(0),
      pageSize: z.coerce.number().int().positive().max(200).optional(),
      category: z.string().optional(),
    }).safeParse(req.query);
    if (!query.success) return sendError(res, 400, 'LEDGER_QUERY_INVALID', 'Invalid history filters');
    const { category, cursor, pageSize } = query.data;
    const rows = category ? txs.filter(tx => tx.type === category) : txs;
    res.json(rows.slice(cursor, pageSize ? cursor + pageSize : undefined));
  });

  registerDiamondRoutes(app, ctx, pricing);

  app.post('/api/moderation/reports', authMiddleware, async (req, res) => {
    const reporterUserId = (req as any).authUserId as string;
    const { targetType, targetId, reason, attachments: rawAttachments } = req.body || {};
    if (!targetType || !targetId || !reason) {
      return sendError(res, 400, 'REPORT_FIELDS_REQUIRED', 'targetType, targetId, reason required');
    }
    if (!['USER', 'ORDER', 'COMPANION'].includes(targetType)) {
      return sendError(res, 400, 'REPORT_TARGET_TYPE_INVALID', 'Invalid targetType');
    }
    let parsedAttachments: ReadonlyArray<{ key?: string; name?: string }> | undefined;
    if (rawAttachments !== undefined) {
      const checked = reportAttachmentsInputSchema.safeParse(rawAttachments);
      if (!checked.success) {
        return sendError(res, 400, 'REPORT_ATTACHMENTS_INVALID', 'Invalid report attachments');
      }
      parsedAttachments = checked.data;
    }
    if (targetType === 'USER') {
      if (typeof targetId !== 'string' || targetId === reporterUserId || !ctx.social.reportable(reporterUserId, targetId)) {
        return sendError(res, 404, 'REPORT_TARGET_UNAVAILABLE', 'This account is unavailable');
      }
      if (typeof reason !== 'string' || !reason.trim() || reason.length > 1000) {
        return sendError(res, 400, 'REPORT_REASON_INVALID', 'Provide a valid report reason');
      }
    }
    if ((targetType === 'ORDER' && !ctx.orders.some(order => order.id === targetId)) ||
        (targetType === 'COMPANION' && !ctx.companions.some(companion => companion.id === targetId))) {
      return sendError(res, 404, 'REPORT_TARGET_UNAVAILABLE', 'This report target is unavailable.');
    }
    const prior = () => moderationReports.find(report => report.reporterUserId === reporterUserId &&
      report.targetType === targetType && report.targetId === targetId && report.status === 'PENDING');
    const existing = prior();
    if (existing) return res.set('Cache-Control', 'private, no-store').json(serializeModerationReport(existing, 'user'));
    const verifiedAttachments = await verifyReportAttachmentInputs(reporterUserId, parsedAttachments, moderationReports, sendError, res);
    if (!verifiedAttachments) return;
    const concurrent = prior();
    if (concurrent) return res.set('Cache-Control', 'private, no-store').json(serializeModerationReport(concurrent, 'user'));
    if (reportAttachmentConflict(moderationReports, verifiedAttachments)) {
      return sendError(res, 409, 'REPORT_ATTACHMENT_DUPLICATE', 'Each uploaded image can only be attached once');
    }
    const rep: ModerationReport = {
      id: `rep_${Math.random().toString(36).slice(2, 10)}`,
      reporterUserId,
      targetType,
      targetId: String(targetId),
      reason: String(reason),
      status: 'PENDING',
      createdAt: Date.now(),
      ...(verifiedAttachments.length ? { attachments: verifiedAttachments } : {}),
    };
    moderationReports.unshift(rep);
    try { persistState(); }
    catch (error) { moderationReports.shift(); throw error; }
    res.set('Cache-Control', 'private, no-store').status(201).json(serializeModerationReport(rep, 'user'));
  });

  app.post('/api/admin/recharge/manual', authMiddleware, requireAdmin('RECHARGE_MANUAL'), (req, res) => {
    const { orderId, action } = req.body;
    const order = rechargeOrders.find(o => o.id === orderId);

    if (!order) return sendError(res, 404, 'RECHARGE_ORDER_NOT_FOUND', 'Order not found');
    if (order.sandboxOnly && !sandboxEnabled()) return sendError(res, 503, 'REAL_RECHARGE_UNAVAILABLE', 'Sandbox orders cannot be credited outside the sandbox');
    if (getUserById(order.userId)?.deletion) return sendError(res, 409, 'DELETION_FUNDS_FROZEN', 'Account deletion freezes funds');
    if (verificationLocks.has(order.id)) return sendError(res, 409, 'RECHARGE_VERIFICATION_BUSY', 'Verification already in progress');
    if (order.status !== 'PENDING') return sendError(res, 400, 'RECHARGE_ORDER_STATE_INVALID', 'Order not in pending state');

    if (action !== 'APPROVE' && action !== 'REJECT') return sendError(res, 400, 'RECHARGE_ACTION_INVALID', 'Use APPROVE or REJECT');
    if (action === 'APPROVE') {
      const actorId = (req as any).authUserId;
      ledger.recordRecharge({ userId: order.userId, amount: order.coins, rechargeOrderId: order.id,
        description: `Manual Credit by Admin ${actorId}`, actorId }, {
        beforePersist() {
          order.status = 'SUCCESS';
          appendAuditLog(actorId, 'RECHARGE_APPROVE', 'recharge', order.id, { status: order.status });
        },
        rollbackExternal() { order.status = 'PENDING'; },
      });
      res.json({ status: 'SUCCESS' });
    } else {
      order.status = 'FAILED';
      appendAuditLog((req as any).authUserId, 'RECHARGE_REJECT', 'recharge', order.id, { status: order.status });
      persistState();
      res.json({ status: 'FAILED' });
    }
  });

  app.post('/api/admin/finance/store-refunds', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const parsed = StoreRefundSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 422, 'STORE_REFUND_INVALID', 'Full refunds only: provide transactionId, channel, eventId, executed: true and fullRefund: true. This recovers coins.');
    }
    try {
      const result = recordStoreRefund(ctx.ledgerState, persistState, (req as any).authUserId, parsed.data as ExecutedStoreRefund);
      return res.status(result.reviewRequired ? 202 : result.alreadyRecorded ? 200 : 201).json({ status: 'REFUNDED', ...result });
    } catch (error) {
      const code = error instanceof Error && error.message.startsWith('STORE_REFUND_') ? error.message : 'STORE_REFUND_SAVE_FAILED';
      const status = code === 'STORE_REFUND_ORDER_NOT_FOUND' ? 404
        : code === 'STORE_REFUND_EXECUTION_REQUIRED' ? 422
        : code === 'STORE_REFUND_SAVE_FAILED' ? 503 : 409;
      return sendError(res, status, code, code);
    }
  });

  app.post('/api/recharge/chargeback', authMiddleware, requireAdmin('RECHARGE_MANUAL'), (req, res) => {
    const parsed = z.object({ transactionId: z.string().min(1).max(128) }).strict().safeParse(req.body);
    if (!parsed.success) return sendError(res, 422, 'CHARGEBACK_INVALID', 'Full chargebacks only. Provide only transactionId.');
    const matches = rechargeOrders.filter(o => o.transactionId === parsed.data.transactionId && ['SUCCESS', 'REFUNDED'].includes(o.status));
    if (matches.length > 1) return sendError(res, 409, 'REFUND_RECONCILIATION_REQUIRED', 'Ambiguous transaction. Review manually.');
    const order = matches[0];
    if (!order || order.status !== 'SUCCESS') {
      return sendError(res, 404, 'RECHARGE_SUCCESS_ORDER_NOT_FOUND', 'Successful order with this transaction ID not found');
    }
    if (getUserById(order.userId)?.deletion?.anonymizedAt) {
      return sendError(res, 409, 'DELETION_FUNDS_FROZEN', 'Account deletion freezes funds');
    }
    try {
      const result = recoverPurchase(ctx.ledgerState, persistState, (req as express.Request & { authUserId: string }).authUserId, order, Date.now());
      const wallet = ctx.wallets[order.userId];
      res.status(result.reviewRequired ? 202 : 200).json({ status: 'REFUNDED', ...result,
        currentBalance: wallet?.balance, recoverableDebt: wallet?.recoverableDebt });
    } catch (error) {
      if (error instanceof Error && error.message === 'STORE_REFUND_LEGACY_RECONCILIATION_REQUIRED') {
        return sendError(res, 409, 'REFUND_RECONCILIATION_REQUIRED', 'Check historical refund manually');
      }
      return sendError(res, 503, 'REFUND_SAVE_FAILED', 'Unable to save recovery');
    }
  });
}
