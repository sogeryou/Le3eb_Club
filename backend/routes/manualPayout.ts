import { randomUUID } from 'node:crypto';
import type express from 'express';
import { z } from 'zod';
import type { AppContext } from '../app/context.js';
import { hasOpenHold, payoutAlerts, payoutFingerprint } from '../domain/manualPayout.js';

const reference = z.string().trim().regex(/^[A-Za-z0-9_.:-]{1,128}$/);
const reason = z.string().trim().min(1).max(500);
const actions = {
  'payout-check': z.object({}).strict().transform(() => ({ check: true as const })),
  // The legacy field records when money was sent, not when the recipient confirmed it.
  'mark-paid': z.object({ orderRef: reference, paidAt: z.number().int().safe().positive() }).strict()
    .transform(({ orderRef, paidAt }) => ({ orderRef, sentAt: paidAt })),
  'confirm-paid': z.object({ orderRef: reference, confirmation: z.enum(['RECEIVED', 'CHAIN_SUCCESS']) }).strict(),
  'confirm-return': z.object({ orderRef: reference, confirmation: z.literal('RETURNED'), reason }).strict(),
  'fail-unsent': z.object({ confirmation: z.literal('NOT_SENT'), reason }).strict(),
};

export function registerManualPayout(app: express.Application, ctx: AppContext, superOnly: express.RequestHandler) {
  const { withdrawalRequests, ledger, sendError } = ctx;
  for (const action of Object.keys(actions) as (keyof typeof actions)[]) {
    app.post('/api/admin/operations/withdrawals/:id/' + action, ctx.authMiddleware, ctx.requireAdmin(), superOnly, (req, res) => {
      res.set('Cache-Control', 'private, no-store');
      const actorId = (req as express.Request & { authUserId: string }).authUserId;
      const row = withdrawalRequests.find(w => w.id === req.params.id);
      if (!row) return sendError(res, 404, 'WITHDRAWAL_NOT_FOUND', 'Withdrawal not found');
      if (row.userId === actorId) return sendError(res, 403, 'WITHDRAWAL_SELF_PAYMENT', 'Self payment forbidden');
      const now = Date.now();
      const parsed = actions[action].safeParse(req.body ?? {});
      if (!parsed.success) return sendError(res, 422, 'WITHDRAWAL_RECEIPT_REQUIRED', 'Check the transfer details and confirmation');
      const data = parsed.data;
      const reply = () => res.json({ ...row, ...payoutAlerts(ctx, row, now) });
      const conflict = () => sendError(res, 409, 'WITHDRAWAL_NOT_APPROVED', 'Refresh the withdrawal status');
      const reconcile = () => sendError(res, 409, 'WITHDRAWAL_RECONCILIATION_REQUIRED', 'Verify the withdrawal history');
      const sent = 'sentAt' in data ? data : undefined;
      const confirmation = 'confirmation' in data ? data.confirmation : undefined;
      const failure = 'reason' in data ? data.reason : undefined;
      const matching = 'orderRef' in data && row.orderRef === data.orderRef;
      if (sent && matching && row.sentAt === sent.sentAt && row.status === 'IN_TRANSIT') return reply();
      if (row.status === 'PAID' && matching && confirmation && confirmation === row.confirmation) return reply();
      if (failure && failure === row.adminNote && (
        (row.status === 'FAILED_RETURNED' && confirmation === 'RETURNED' && matching) ||
        (row.status === 'FAILED_NOT_SENT' && confirmation === 'NOT_SENT'))) return reply();
      const inTransit = action === 'confirm-paid' || action === 'confirm-return';
      if (row.status !== (inTransit ? 'IN_TRANSIT' : 'APPROVED') || !row.reviewedAt || !row.reviewedBy ||
          row.reviewedBy === row.userId) return conflict();
      if (row.paidAt !== undefined || row.paidBy !== undefined || row.confirmation !== undefined ||
          row.failedAt !== undefined || row.failedBy !== undefined || !hasOpenHold(ctx, row)) return reconcile();
      if (inTransit) {
        if (!matching || !row.orderRef || !row.sentAt || row.sentAt < row.reviewedAt || row.sentAt > now || !row.sentBy ||
            row.sentBy === row.userId || row.orderRefFingerprint !== payoutFingerprint(row.orderRef)) return reconcile();
      } else if (row.orderRef !== undefined || row.orderRefFingerprint !== undefined || row.sentAt !== undefined || row.sentBy !== undefined) {
        return reconcile();
      }
      const debt = ledger.readUserAccounts(row.userId).recoverableDebt;
      const before = { ...row };
      const rollback = () => { withdrawalRequests[withdrawalRequests.indexOf(row)] = before; };
      if (action === 'payout-check' || sent) {
        if (!sent) {
          if (debt > 0) return sendError(res, 409, 'WALLET_DEBT_BLOCKED', 'Repay refund debt before payment');
          if (ctx.getBanError(ctx.getUserById(row.userId), 'WITHDRAW')) {
            return sendError(res, 403, 'DIAMOND_ACTION_BLOCKED', 'Payment unavailable');
          }
        } else {
          if (sent.sentAt < row.reviewedAt || sent.sentAt > now) return sendError(res, 422, 'WITHDRAWAL_RECEIPT_INVALID', 'Invalid transfer time');
          const fingerprint = payoutFingerprint(sent.orderRef);
          if (withdrawalRequests.some(w => w.orderRefFingerprint === fingerprint || (w.orderRef && payoutFingerprint(w.orderRef) === fingerprint))) {
            return sendError(res, 409, 'WITHDRAWAL_REFERENCE_USED', 'Transfer reference already recorded');
          }
          Object.assign(row, sent, { status: 'IN_TRANSIT', sentBy: actorId, orderRefFingerprint: fingerprint });
        }
        const count = ctx.auditLogs.length;
        try {
          ctx.appendAuditLog(actorId, sent ? 'WITHDRAW_SENT' : 'WITHDRAW_PAYOUT_CHECK', 'withdrawal', row.id,
            { payoutUsd: row.payoutUsd, sentAt: row.sentAt, recoverableDebt: debt });
          ctx.persistState();
        } catch (err) {
          rollback();
          ctx.auditLogs.splice(0, ctx.auditLogs.length - count);
          throw err;
        }
        return sent ? reply() : res.json({ id: row.id, payoutUsd: row.payoutUsd, checkedAt: now, manualOnly: true });
      }

      const details = { userId: row.userId, withdrawalId: row.id, actorId, timestamp: now };
      const audit = { confirmation, diamondAmount: row.diamondAmount, payoutUsd: row.payoutUsd, recoverableDebt: debt };
      if (failure) {
        const count = ctx.systemNotifications.length;
        ledger.recordWithdrawalRelease(details, {
          beforePersist() {
            row.status = inTransit ? 'FAILED_RETURNED' : 'FAILED_NOT_SENT';
            row.failedAt = now;
            row.failedBy = actorId;
            row.adminNote = failure;
            ctx.systemNotifications.unshift({ id: randomUUID(), kind: 'WITHDRAWAL_FAILED', recipientId: row.userId,
              preview: failure, timestamp: now });
            ctx.appendAuditLog(actorId, 'WITHDRAW_' + row.status, 'withdrawal', row.id, audit);
          },
          rollbackExternal() {
            rollback();
            ctx.systemNotifications.splice(0, ctx.systemNotifications.length - count);
          },
        });
      } else if (confirmation === 'RECEIVED' || confirmation === 'CHAIN_SUCCESS') {
        ledger.recordWithdrawalSettle({ ...details, diamondAmount: row.diamondAmount, fromFrozen: true,
          description: 'Manual withdrawal paid' }, {
          beforePersist() {
            Object.assign(row, { status: 'PAID', paidBy: actorId, paidAt: now, confirmation });
            ctx.appendAuditLog(actorId, 'WITHDRAW_PAID', 'withdrawal', row.id, audit);
          },
          rollbackExternal: rollback,
        });
      } else return conflict();
      return reply();
    });
  }
}
