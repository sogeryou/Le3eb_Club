import type { Application, Request, Response } from 'express';
import { z } from 'zod';
import { LEDGER_CATEGORIES } from '../../shared/assetLedger.js';
import type { AppContext } from '../app/context.js';
import { buildRefundTrace, unifiedSnapshot, unifiedDeltas, toBalanceSnapshot } from '../domain/assetLedger.js';
import { adminRegionMatches } from '../domain/regionScope.js';

const integer = z.coerce.number().int().safe().nonnegative();
const filters = z.object({
  page: integer.min(1).default(1), pageSize: integer.min(1).max(200).default(50),
  cursor: integer.optional(), sortDir: z.enum(['asc', 'desc']).default('desc'),
  category: z.string().transform(v => v.split(',')).refine(items => items.every(item =>
    LEDGER_CATEGORIES.some(c => c === item))).optional(),
  start: integer.optional(), end: integer.optional(), currency: z.enum(['COIN','DIAMOND']).optional(),
  referenceId: z.string().optional(), txGroupId: z.string().optional(), userId: z.string().optional(),
  status: z.enum(['OPEN','PARTIALLY_REPAID','SETTLED']).optional(), minRemaining: integer.optional(),
}).refine(q => (q.start ?? 0) <= (q.end ?? Infinity));

function paginate<T>(rows: T[], query: z.infer<typeof filters>) {
  const { page, pageSize } = query;
  const offset = query.cursor ?? (page - 1) * pageSize;
  return { items: rows.slice(offset, offset + pageSize), page, pageSize, total: rows.length,
    nextCursor: offset + pageSize < rows.length ? String(offset + pageSize) : null };
}

export function registerLedgerRoutes(app: Application, ctx: AppContext) {
  const { ledger, ledgerState: state, sendError } = ctx;
  const route = (path: string, handler: (req: Request, res: Response, query: z.infer<typeof filters>) => unknown) =>
    app.get('/api/admin/finance/' + path, ctx.authMiddleware, ctx.requireAdmin('FINANCE_RECON'), (req, res) => {
      res.set('Cache-Control', 'no-store');
      const parsed = filters.safeParse(req.query);
      if (!parsed.success) return sendError(res, 400, 'LEDGER_QUERY_INVALID', 'Invalid ledger filters');
      const id = req.params.userId ?? parsed.data.userId;
      const user = id && ctx.getUserById(id);
      if (id && (!user || !adminRegionMatches(req, user.region))) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
      return handler(req, res, parsed.data);
    });

  route('users/:userId/ledger', (req, res, q) => {
    const { id, username, region, accountStatus } = ctx.getUserById(req.params.userId)!;
    const rows = state.assetLedgerEntries!.filter(e => e.userId === id &&
      (!q.currency || e.currency === q.currency) && (!q.category || q.category.includes(e.category)) &&
      (!q.referenceId || e.referenceId === q.referenceId) && (!q.txGroupId || e.txGroupId === q.txGroupId) &&
      e.timestamp >= (q.start ?? 0) && e.timestamp <= (q.end ?? Infinity));
    if (q.sortDir === 'desc') rows.reverse();
    const balances = toBalanceSnapshot(ledger.readUserAccounts(id));
    const check = ledger.verifyInvariants(id);
    const page = paginate(rows, q);
    return res.json({ user: { id, username, region, accountStatus },
      balances: { ...balances, spendingBlockedByDebt: balances.recoverableDebt > 0 },
      reconciliation: { ...check, discrepancies: check.violations }, ...page,
      items: page.items.map(e => ({ ...e, deltas: unifiedDeltas(e.deltas), snapshotsAfter: unifiedSnapshot(e.snapshotsAfter), lotIds: [...new Set([
        ...state.assetLots!.filter(l => l.originLedgerEntryId === e.id).map(l => l.id),
        ...state.assetAllocationEdges!.filter(a => a.ledgerEntryId === e.id).map(a => a.fromLotId),
      ])] })),
    });
  });
  for (const path of ['debts','users/:userId/debts']) route(path, (req, res, q) => {
    const userId = req.params.userId ?? q.userId;
    const debts = state.debtObligations!.filter(d => (!userId || d.userId === userId) &&
      (!q.status || d.status === q.status) && adminRegionMatches(req, ctx.getUserById(d.userId)?.region) &&
      d.remainingAmount >= (q.minRemaining ?? 0));
    if (q.sortDir === 'desc') debts.reverse();
    const page = paginate(debts, q);
    const obligations = page.items.map(d => ({ ...d,
      repayments: state.assetAllocationEdges!.filter(a => a.edgeType === 'DEBT_REPAY' && a.targetId === d.id).map(a => {
        const lot = state.assetLots!.find(l => l.id === a.fromLotId);
        return { edgeId: a.id, ledgerEntryId: a.ledgerEntryId, sourceLotId: a.fromLotId,
          sourceRechargeOrderId: lot?.sourceType === 'RECHARGE' ? lot.sourceRefId : null, amount: a.amount, createdAt: a.createdAt };
      }),
    }));
    const totalRecoverableDebt = debts.reduce((n,d) => n + d.remainingAmount, 0);
    return res.json({ userId, ...page, items: obligations, obligations, summary: { totalRecoverableDebt,
      spendingBlockedByDebt: totalRecoverableDebt > 0, openDebtCount: debts.filter(d => d.remainingAmount).length,
      totalPrincipal: debts.reduce((n,d) => n + d.principalAmount, 0), totalRepaid: debts.reduce((n,d) => n + d.repaidAmount, 0) } });
  });
  route('refunds/:lookupId/trace', (req, res) => {
    const trace = buildRefundTrace(state, req.params.lookupId);
    if (!trace || !adminRegionMatches(req, ctx.getUserById(trace.recharge.userId)?.region))
      return sendError(res, 404, 'REFUND_TRACE_NOT_FOUND', 'Recharge not found');
    return res.json(trace);
  });
  route('invariants/check', (_req, res, q) => res.json(ledger.verifyInvariants(q.userId)));
}
