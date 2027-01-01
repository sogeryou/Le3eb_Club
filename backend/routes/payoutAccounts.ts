import type express from 'express';
import type { AppContext } from '../app/context.js';
import { accountSchema, payoutOptions, referenceOf, snapshot, unseal } from '../domain/payoutAccount.js';
import { adminRegionMatches } from '../domain/regionScope.js';

export function registerPayoutAccounts(app: express.Application, ctx: AppContext) {
  const { authMiddleware: auth, sendError, savedPayoutAccounts: saved } = ctx;
  const actor = (req: express.Request) => (req as express.Request & { authUserId: string }).authUserId;
  const path = '/api/wallet/payout-account';
  app.get(path, auth, (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const row = saved.find(r => r.userId === actor(req));
    try {
      const account = row ? accountSchema.parse(JSON.parse(unseal(row.envelope, 'saved:' + row.userId))) : null;
      res.json({ account, options: payoutOptions() });
    } catch { return sendError(res, 503, 'PAYOUT_DATA_UNAVAILABLE', 'Account unavailable'); }
  });
  app.delete(path, auth, (req, res) => {
    const index = saved.findIndex(r => r.userId === actor(req));
    if (index >= 0) {
      const [removed] = saved.splice(index, 1);
      try { ctx.persistState(); }
      catch (err) { saved.splice(index, 0, removed); throw err; }
    }
    res.status(204).end();
  });
  app.get('/api/admin/operations/withdrawals/:id/account', auth, ctx.requireAdmin('FINANCE_RECON'), (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const role = ctx.getUserById(actor(req))?.adminRoleTemplate;
    if (role !== 'SUPER_ADMIN' && role !== 'FINANCE_ADMIN') return sendError(res, 403, 'PAYOUT_ACCESS_DENIED', 'Access denied');
    const row = ctx.withdrawalRequests.find(w => w.id === req.params.id);
    if (!row || !adminRegionMatches(req, ctx.getUserById(row.userId)?.region)) {
      return sendError(res, 404, 'WITHDRAWAL_NOT_FOUND', 'Withdrawal not found');
    }
    const before = ctx.auditLogs.length;
    try {
      ctx.appendAuditLog(actor(req), 'WITHDRAW_ACCOUNT_READ', 'withdrawal', row.id, {});
      ctx.persistState();
    } catch (err) { ctx.auditLogs.splice(0, ctx.auditLogs.length - before); throw err; }
    if (!row.accountSnapshot) return sendError(res, 409, 'PAYOUT_ACCOUNT_REQUIRED', 'Account missing or removed');
    try {
      const account = snapshot(row);
      if (!account) throw Error();
      res.json({ id: row.id, account, orderRef: referenceOf(row) });
    } catch { return sendError(res, 503, 'PAYOUT_DATA_UNAVAILABLE', 'Account unavailable'); }
  });
}
