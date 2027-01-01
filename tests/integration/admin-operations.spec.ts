import { approveFixture } from '../helpers/financeReview.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startAdminFixtureApp } from '../helpers/adminFixture.js';

// Locks the current behaviour of every admin write route that still lives in
// backend/server.ts: who may call it, what it changes, and the audit record it
// leaves. Moving these routes out of server.ts must keep all of this green.

describe.sequential('admin operations routes', () => {
  let fx: Awaited<ReturnType<typeof startAdminFixtureApp>>;
  const call = (...args: Parameters<typeof fx.call>) => fx.call(...args);
  const find = (collection: string, id: string) => fx.find(collection, id);
  const audit = (action: string, targetId: string) => fx.audit(action, targetId);
  const state = () => fx.app.state();
  let tokens: typeof fx.tokens;

  beforeAll(async () => {
    fx = await startAdminFixtureApp();
    tokens = fx.tokens;
  }, 60_000);
  afterAll(async () => { if (fx) await fx.stop(); }, 10_000);

  it('rejects every admin write route for a signed-out caller and a normal user', async () => {
    const routes: Array<[string, string]> = [
      ['POST', '/api/admin/companions/fx_cp_pending/review'],
      ['PATCH', '/api/admin/companions/fx_cp_pending/game'],
      ['PATCH', '/api/admin/companions/local_cp_pubg/operator'],
      ['POST', '/api/admin/orders/fx_order_disputed/action'],
      ['POST', '/api/admin/reviews/fx_review/moderate'],
      ['POST', '/api/admin/risk-events/fx_risk/resolve'],
      ['POST', '/api/admin/operations/users/local_buyer_1/voucher'],
      ['POST', '/api/admin/operations/users/local_buyer_2/profile'],
      ['POST', '/api/admin/operations/withdrawals/fx_withdrawal/review'],
      ['POST', '/api/admin/operations/reports/fx_report/resolve'],
    ];
    for (const [method, url] of routes) {
      expect((await call(method, url, undefined, {})).status, `${method} ${url} signed out`).toBe(401);
      expect((await call(method, url, tokens.buyer, {})).status, `${method} ${url} as buyer`).toBe(403);
    }
  });

  it('limits each route to admins holding its permission', async () => {
    // The content admin has COMPANION_REVIEW and REVIEW_MODERATE only.
    const denied: Array<[string, string]> = [
      ['POST', '/api/admin/orders/fx_order_disputed/action'],
      ['POST', '/api/admin/risk-events/fx_risk/resolve'],
      ['POST', '/api/admin/operations/users/local_buyer_1/voucher'],
      ['POST', '/api/admin/operations/withdrawals/fx_withdrawal/review'],
    ];
    for (const [method, url] of denied) {
      expect((await call(method, url, tokens.content, {})).status, `${method} ${url}`).toBe(403);
    }
  });

  it('returns 404 for records that do not exist', async () => {
    const missing: Array<[string, string]> = [
      ['POST', '/api/admin/companions/nope/review'],
      ['POST', '/api/admin/orders/nope/action'],
      ['POST', '/api/admin/reviews/nope/moderate'],
      ['POST', '/api/admin/risk-events/nope/resolve'],
      ['POST', '/api/admin/operations/users/nope/voucher'],
      ['POST', '/api/admin/operations/users/nope/profile'],
      ['POST', '/api/admin/operations/withdrawals/nope/review'],
      ['POST', '/api/admin/operations/reports/nope/resolve'],
    ];
    for (const [method, url] of missing) {
      expect((await call(method, url, tokens.super, {})).status, `${method} ${url}`).toBe(404);
    }
  });

  describe('companion review', () => {
    it('requires a reason to reject and refuses unknown actions', async () => {
      const url = '/api/admin/companions/fx_cp_pending/review';
      expect((await call('POST', url, tokens.content, { action: 'MAYBE' })).status).toBe(400);
      expect((await call('POST', url, tokens.content, { action: 'REJECT' })).status).toBe(400);
      expect(find('companions', 'fx_cp_pending').status).toBe('PENDING_REVIEW');
    });

    it('resolves a pending application to a catalog game before review', async () => {
      const url = '/api/admin/companions/fx_cp_pending/game';
      expect((await call('PATCH', url, tokens.content, { gameId: 'not-a-game' })).status).toBe(400);
      const moved = await call('PATCH', url, tokens.content, { gameId: 'fc' });
      expect(moved.status).toBe(200);
      expect(find('companions', 'fx_cp_pending')).toMatchObject({ status: 'PENDING_REVIEW' });
      expect(audit('COMPANION_GAME_RESOLVE', 'fx_cp_pending')).toBeTruthy();
    });

    it('approves a pending application, promotes the applicant and audits it', async () => {
      const result = await call('POST', '/api/admin/companions/fx_cp_pending/review', tokens.content, { action: 'APPROVE' });
      expect(result.status).toBe(200);
      expect(find('companions', 'fx_cp_pending').status).toBe('APPROVED');
      expect(find('users', 'local_buyer_2').role).toBe('PLAYER');
      expect(audit('COMPANION_APPROVE', 'fx_cp_pending')).toBeTruthy();
    });

    it('refuses to review an application twice', async () => {
      const again = await call('POST', '/api/admin/companions/fx_cp_pending/review', tokens.content, { action: 'APPROVE' });
      expect(again.status).toBe(409);
    });

    it('protects an approved game from legacy reassignment', async () => {
      const before = find('companions', 'fx_cp_pending');
      const moved = await call('PATCH', '/api/admin/companions/fx_cp_pending/game', tokens.content, { gameId: 'pubg' });
      expect(moved.status).toBe(409);
      expect(find('companions', 'fx_cp_pending')).toEqual(before);
    });

    it('keeps operator prices inside the level band', async () => {
      const url = '/api/admin/companions/local_cp_pubg/operator';
      expect((await call('PATCH', url, tokens.content, { hourlyRate: -1 })).status).toBe(400);
      const ok = await call('PATCH', url, tokens.content, { hourlyRate: 7 });
      expect(ok.status).toBe(200);
      expect(audit('COMPANION_OPERATOR_UPDATE', 'local_cp_pubg')).toBeTruthy();
    });
  });

  describe('orders', () => {
    it('refuses unknown order actions', async () => {
      expect((await call('POST', '/api/admin/orders/fx_order_disputed/action', tokens.super, { action: 'DELETE' })).status).toBe(400);
    });

    it('resolves an unfunded dispute as completed and audits it', async () => {
      const result = await call('POST', '/api/admin/orders/fx_order_disputed/action', tokens.super, { action: 'RESOLVE_DISPUTE' });
      expect(result.status).toBe(200);
      expect(find('orders', 'fx_order_disputed').status).toBe('COMPLETED');
      expect(audit('ORDER_RESOLVE_DISPUTE', 'fx_order_disputed')).toBeTruthy();
    });

    it('treats force-cancelling an already cancelled order as a no-op', async () => {
      const result = await call('POST', '/api/admin/orders/fx_order_created/action', tokens.super, { action: 'FORCE_CANCEL' });
      expect(result.status).toBe(200);
      expect(result.body.status).toBe('CANCELLED');
    });
  });

  describe('reviews, risk events and reports', () => {
    it('rejects a review with a reason and audits it', async () => {
      const url = '/api/admin/reviews/fx_review/moderate';
      expect((await call('POST', url, tokens.content, {})).status).toBe(400);
      const result = await call('POST', url, tokens.content, { action: 'REJECT', reason: 'spam' });
      expect(result.status).toBe(200);
      expect(find('reviews', 'fx_review')).toMatchObject({ status: 'REJECTED', moderationReason: 'spam' });
      expect(audit('REVIEW_REJECT', 'fx_review')).toBeTruthy();
    });

    it('resolves a risk event and records who did it', async () => {
      const result = await call('POST', '/api/admin/risk-events/fx_risk/resolve', tokens.super);
      expect(result.status).toBe(200);
      expect(find('riskEvents', 'fx_risk')).toMatchObject({ status: 'RESOLVED', resolvedBy: 'local_admin' });
      expect(audit('RISK_RESOLVE', 'fx_risk')).toBeTruthy();
    });

    it('resolves a moderation report and audits it', async () => {
      const url = '/api/admin/operations/reports/fx_report/resolve';
      expect((await call('POST', url, tokens.content, { status: 'DONE' })).status).toBe(400);
      const result = await call('POST', url, tokens.content, { status: 'DISMISSED', note: 'not abusive' });
      expect(result.status).toBe(200);
      expect(find('moderationReports', 'fx_report')).toMatchObject({ status: 'DISMISSED', resolutionNote: 'not abusive' });
      expect(audit('REPORT_RESOLVE', 'fx_report')).toBeTruthy();
    });
  });

  describe('user operations', () => {
    it('grants voucher coins, refuses non-positive amounts and audits it', async () => {
      const url = '/api/admin/operations/users/local_buyer_1/voucher';
      expect((await call('POST', url, tokens.super, { coins: 0 })).status).toBe(400);
      expect((await call('POST', url, tokens.super, { coins: -5 })).status).toBe(400);
      const before = state().wallets.local_buyer_1.balance;
      const result = await call('POST', url, tokens.super, { coins: 25, code: 'WELCOME' });
      expect(result.status).toBe(202);
      expect(state().wallets.local_buyer_1.balance).toBe(before);
      await approveFixture(fx.app.origin, result.body.id);
      expect(state().wallets.local_buyer_1.balance).toBe(before + 25);
      expect(audit('USER_VOUCHER_GRANT', 'local_buyer_1')).toBeTruthy();
    });

    it('edits a user profile, refuses a taken username and never edits admins', async () => {
      const url = '/api/admin/operations/users/local_buyer_2/profile';
      expect((await call('POST', '/api/admin/operations/users/local_content_admin/profile', tokens.super, { username: 'Someone Else' })).status).toBe(400);
      const result = await call('POST', url, tokens.super, { username: 'Renamed Buyer', country: 'SA' });
      expect(result.status).toBe(200);
      expect(find('users', 'local_buyer_2')).toMatchObject({ username: 'Renamed Buyer', country: 'SA' });
      expect(audit('USER_PROFILE_UPDATE', 'local_buyer_2')).toBeTruthy();
      const taken = await call('POST', '/api/admin/operations/users/local_buyer_1/profile', tokens.super, { username: 'Renamed Buyer' });
      expect(taken.status).toBe(409);
    });

    it('freezes an account with ban modules and audits it', async () => {
      const result = await call('POST', '/api/admin/operations/users/local_buyer_2/account-status', tokens.super, {
        accountStatus: 'FROZEN', banModules: { PRIVATE_CHAT: true },
      });
      expect(result.status).toBe(200);
      expect(find('users', 'local_buyer_2')).toMatchObject({ accountStatus: 'FROZEN', banModules: { PRIVATE_CHAT: true } });
      expect(audit('USER_ACCOUNT_STATUS', 'local_buyer_2')).toBeTruthy();
    });
  });

  describe('withdrawals', () => {
    it('refuses to approve more diamonds than the user holds', async () => {
      const result = await call('POST', '/api/admin/operations/withdrawals/fx_withdrawal_large/review', tokens.super, { decision: 'APPROVE' });
      expect(result.status).toBe(400);
      expect(find('withdrawalRequests', 'fx_withdrawal_large').status).toBe('PENDING');
      expect(state().diamondWallets.local_buyer_1.balance).toBe(100);
    });

    it('approves a legacy pending withdrawal by freezing once without settling', async () => {
      const url = '/api/admin/operations/withdrawals/fx_withdrawal/review';
      expect((await call('POST', url, tokens.super, { decision: 'MAYBE' })).status).toBe(400);
      const result = await call('POST', url, tokens.super, { decision: 'APPROVE', note: 'paid' });
      expect(result.status).toBe(200);
      expect(find('withdrawalRequests', 'fx_withdrawal')).toMatchObject({ status: 'APPROVED', reviewedBy: 'local_admin', adminNote: 'paid' });
      expect(state().diamondWallets.local_buyer_1.balance).toBe(40);
      expect(state().diamondWallets.local_buyer_1.frozenBalance).toBe(60);
      expect(state().assetLedgerEntries.filter((e: { referenceId: string }) => e.referenceId === 'fx_withdrawal'))
        .toEqual([expect.objectContaining({ category: 'WITHDRAW_HOLD' })]);
      expect(audit('WITHDRAW_APPROVE', 'fx_withdrawal')).toBeTruthy();
      const again = await call('POST', url, tokens.super, { decision: 'APPROVE' });
      expect(again.status).toBe(400);
      expect(state().diamondWallets.local_buyer_1.balance).toBe(40);
    });

    it('rejects a withdrawal without moving diamonds', async () => {
      const result = await call('POST', '/api/admin/operations/withdrawals/fx_withdrawal_large/review', tokens.super, { decision: 'REJECT', note: 'Invalid amount' });
      expect(result.status).toBe(200);
      expect(find('withdrawalRequests', 'fx_withdrawal_large').status).toBe('REJECTED');
      expect(state().diamondWallets.local_buyer_1.balance).toBe(40);
    });
  });
});
