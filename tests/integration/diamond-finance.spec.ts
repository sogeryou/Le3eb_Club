import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';
import { verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import { validateSnapshot } from '../../scripts/pg-import.js';

describe.sequential('diamond finance', () => {
  let app: IsolatedApp;
  let admin: string, buyer: string, other: string, content: string;
  const settings = '/api/admin/finance/diamond-policy';
  const exchange = '/api/wallet/exchange';
  const withdraw = '/api/wallet/withdraw-requests';
  const queue = '/api/admin/operations/withdrawals';
  const call = async (url: string, token: string, body?: object, key: string = randomUUID(), method = body ? 'POST' : 'GET') => {
    const response = await fetch(app.origin + url, { method, headers: {
      Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Idempotency-Key': key,
    }, body: body && JSON.stringify(body) });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  const credit = (id: string, diamondDelta: number) =>
    call('/api/admin/operations/users/' + id + '/wallet-adjust', admin, { diamondDelta, reason: 'Isolated fixture' });
  const submit = (key?: string) => call(withdraw, buyer, { diamondAmount: 3000, channel: 'manual' }, key);
  const cancel = (id: string, token = buyer) => call(withdraw + '/' + id + '/cancel', token, {});
  const review = (id: string, decision: string, note?: string, token = admin) =>
    call(queue + '/' + id + '/review', token, { decision, note });
  const patch = (version: number, rules: object, token = admin) =>
    call(settings, token, { expectedVersion: version, rules, reason: 'New terms' }, randomUUID(), 'PATCH');
  const balance = () => app.state().diamondWallets.local_buyer_1;
  beforeAll(async () => {
    app = await isolatedApp({ seeded: true });
    [admin, buyer, other, content] = await Promise.all(['admin', 'buyer1', 'buyer2', 'content-admin'].map(async name =>
      (await call('/api/auth/login', '', { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token));
    expect((await credit('local_buyer_1', 12000)).status).toBe(200);
    expect((await credit('local_buyer_2', 100)).status).toBe(200);
  }, 60000);
  afterAll(async () => { await app?.stop(); });

  it('holds once and rejects missing keys, changed payloads and unauthorized decisions', async () => {
    expect((await call(withdraw, buyer, { diamondAmount: 3000 }, '')).status).toBe(422);
    expect((await call(withdraw, buyer, { diamondAmount: 3000, channel: 'bank' })).status).toBe(422);
    expect((await call(withdraw, buyer, { diamondAmount: 2999 })).body.error.code).toBe('WITHDRAW_BELOW_MIN');
    expect((await call('/api/money/policy', buyer)).body).toMatchObject({ withdrawalsEnabled: true, exchangeEnabled: true, maxWithdrawDiamonds: 249999 });
    expect((await call(withdraw, buyer, { diamondAmount: 3001 })).body.error.code).toBe('WITHDRAW_STEP_INVALID');
    expect((await call(withdraw, buyer, { diamondAmount: 250000 })).body.error.code).toBe('WITHDRAW_ABOVE_MAX');
    expect((await call(withdraw, buyer, { diamondAmount: 250001 })).body.error.code).toBe('WITHDRAW_ABOVE_MAX');
    const pair = await Promise.all([submit('same-key'), submit('same-key')]);
    expect(pair.map(r => r.status).sort()).toEqual([200, 201]);
    expect(pair[0].body).toEqual(pair[1].body);
    const { id } = pair[0].body;
    expect(pair[0].body).toMatchObject({ payoutUsd: 20, feeUsd: 0, status: 'PENDING' });
    expect(balance()).toMatchObject({ balance: 9000, frozenBalance: 3000 });
    expect((await call(withdraw, buyer, { diamondAmount: 6000 }, 'same-key')).status).toBe(409);
    expect((await cancel(id, other)).status).toBe(404);
    expect((await review(id, 'APPROVE', '', content)).status).toBe(403);
    expect((await review(id, 'REJECT', '  ')).status).toBe(422);
    expect((await call(queue, buyer)).status).toBe(403);
    expect((await call(queue, admin)).body.items[0].id).toBe(id);
    expect((await call(exchange, buyer, { diamondAmount: 9001 })).status).toBe(409);
  });

  it('versions restricted config, survives restart and retains original payout terms', async () => {
    const changes = { exchangeCoins: 2, exchangeDiamonds: 3, withdrawPlatformFeeRate: 0.1 };
    expect((await patch(0, changes, content)).status).toBe(403);
    expect((await patch(0, { exchangeCoins: 0 })).status).toBe(422);
    expect((await patch(0, { coinsPerUsd: 1 })).status).toBe(422);
    expect((await patch(0, { maxWithdrawDiamonds: 1 })).status).toBe(422);
    const results = await Promise.all([patch(0, changes), patch(0, changes)]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    await app.restart();
    expect((await call(settings, admin)).body).toMatchObject({ version: 1, rules: changes });
    expect((await call('/api/money/policy', buyer)).body).toMatchObject({ ...changes, exchangeEnabled: true });
    const row = (await submit('same-key')).body;
    expect(row.payoutUsd).toBe(20);
    expect((await review(row.id, 'APPROVE')).body.status).toBe('APPROVED');
    expect((await cancel(row.id)).status).toBe(409);
    expect((await review(row.id, 'APPROVE')).status).toBe(400);
    expect(balance()).toMatchObject({ balance: 9000, frozenBalance: 3000 });
    expect(app.state().diamondPolicies).toHaveLength(1);
    expect(app.state().auditLogs).toContainEqual(expect.objectContaining({ action: 'DIAMOND_POLICY_UPDATE',
      actorUserId: 'local_admin', metadata: expect.objectContaining({ before: expect.objectContaining({ version: 0 }),
        after: expect.objectContaining({ version: 1 }) }) }));
  }, 30000);

  it('limits parallel requests, restores frozen amounts once and frees rejected and cancelled slots', async () => {
    const requests = await Promise.all([submit(), submit(), submit()]);
    const accepted = requests.filter(r => r.status === 201);
    expect(accepted).toHaveLength(2);
    expect(accepted[0].body.payoutUsd).toBe(18);
    expect(requests.find(r => r.status === 409)?.body.error.code).toBe('WITHDRAWAL_WEEKLY_LIMIT');
    const [a, b] = accepted.map(r => r.body.id);
    expect((await cancel(a)).body.status).toBe('CANCELLED');
    expect((await cancel(a)).body.status).toBe('CANCELLED');
    expect((await review(b, 'REJECT', 'Incorrect details')).body.status).toBe('REJECTED');
    expect((await review(b, 'REJECT', 'Again')).status).toBe(400);
    expect(balance()).toMatchObject({ balance: 9000, frozenBalance: 3000 });
    const fresh = await submit();
    expect(fresh.status).toBe(201);
    const race = await Promise.all([cancel(fresh.body.id), review(fresh.body.id, 'REJECT', 'Check')]);
    expect(race.filter(r => r.status === 200)).toHaveLength(1);
    expect(balance()).toMatchObject({ balance: 9000, frozenBalance: 3000 });
    expect(verifyLedgerInvariants(app.state()).violations).toEqual([]);
  });

  it('floors once, prevents overspending, and replays the original exchange after policy updates', async () => {
    const trade = () => call(exchange, other, { diamondAmount: 80 }, 'exchange-1');
    const both = await Promise.all([trade(), trade()]);
    expect(both.map(r => r.status).sort()).toEqual([200, 201]);
    expect(both[0].body).toEqual(both[1].body);
    expect(both[0].body.coins).toBe(53);
    expect((await call(exchange, other, { diamondAmount: 81 }, 'exchange-1')).status).toBe(409);
    expect((await call(exchange, other, { diamondAmount: 1 })).status).toBe(422);
    const race = await Promise.all([1, 2].map(() => call(exchange, other, { diamondAmount: 20 })));
    expect(race.map(r => r.status).sort()).toEqual([201, 409]);
    expect((await patch(1, { exchangeDiamonds: 100, exchangeCoins: 100 })).status).toBe(200);
    expect((await trade()).body).toEqual(both[0].body);
    const state = app.state();
    expect(state.wallets.local_buyer_2.balance).toBe(66);
    expect(state.diamondWallets.local_buyer_2.balance).toBe(0);
    expect(verifyLedgerInvariants(state).balanced).toBe(true);
    expect(() => validateSnapshot(state)).not.toThrow();
  });

  it('rolls back requests, policy, audit and ledger on failed saves', async () => {
    const file = path.join(app.root, 'backend/data/storage.json');
    const before = app.state();
    renameSync(file, file + '.held');
    mkdirSync(file);
    try {
      expect((await patch(2, { exchangeCoins: 20 })).status).toBe(500);
      expect((await submit('retry-later')).status).toBe(500);
      expect((await call(exchange, buyer, { diamondAmount: 100 })).status).toBe(500);
    } finally { rmSync(file, { recursive: true }); renameSync(file + '.held', file); }
    expect((await call(settings, admin)).body.version).toBe(2);
    expect((await submit('retry-later')).status).toBe(201);
    expect(balance()).toMatchObject({ balance: 6000, frozenBalance: 6000 });
    expect(app.state().auditLogs).toHaveLength(before.auditLogs.length + 1);
    expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
  });

  it('keeps financial review separate from pricing and blocks self review', async () => {
    await app.restart({}, () => {
      const state = app.state();
      const reviewer = state.users.find((u: { id: string }) => u.id === 'local_content_admin');
      reviewer.adminRoleTemplate = 'FINANCE_ADMIN';
      reviewer.permissions = ['FINANCE_RECON'];
      writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    expect((await call(queue, content)).status).toBe(200);
    expect((await call(settings, content)).status).toBe(403);
    expect((await patch(2, { withdrawWeeklyLimit: 10 }, content)).status).toBe(403);
    expect((await credit('local_content_admin', 3000)).status).toBe(200);
    const row = await call(withdraw, content, { diamondAmount: 3000 });
    expect(row.status).toBe(201);
    expect((await review(row.body.id, 'APPROVE', '', content)).body.error.code).toBe('WITHDRAWAL_SELF_REVIEW');
    expect((await review(row.body.id, 'REJECT', 'Self', content)).status).toBe(403);
    expect((await cancel(row.body.id, content)).status).toBe(200);
    expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
  }, 30000);

  const payoutCheck = (id: string, token = admin) => call(queue + '/' + id + '/payout-check', token, {});
  const markPaid = (id: string, proof: object, token = admin) => call(queue + '/' + id + '/mark-paid', token, proof);
  it('checks debt at each pre-payment stage but records a completed transfer once and repays via exchange', async () => {
    const approved = app.state().withdrawalRequests.find((w: { status: string }) => w.status === 'APPROVED');
    const pending = (await submit('retry-later')).body;
    expect((await payoutCheck(approved.id)).body).toMatchObject({ manualOnly: true, payoutUsd: 20 });
    const proof = { paidAt: Date.now(), orderRef: 'fixture-receipt-1' };
    expect((await payoutCheck(approved.id, content)).status).toBe(403);
    expect((await markPaid(approved.id, proof, content)).status).toBe(403);
    expect((await markPaid(approved.id, proof, buyer)).status).toBe(403);
    expect((await markPaid(approved.id, {})).status).toBe(422);
    expect((await markPaid(approved.id, { ...proof, paidAt: approved.reviewedAt - 1 })).status).toBe(422);
    expect((await markPaid(pending.id, proof)).status).toBe(409);

    // A chargeback after the operator paid, before the receipt was recorded.
    const policy = (await call('/api/money/policy', buyer)).body;
    const purchase = await call('/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    const transactionId = 'diamond-chargeback';
    expect((await call('/api/recharge/verify', buyer, { orderId: purchase.body.id, transactionId, receipt: 'sandbox-ok', status: 'SUCCESS' })).body.status).toBe('SUCCESS');
    expect((await call('/api/admin/operations/users/local_buyer_1/wallet-adjust', admin, { coinDelta: -100, reason: 'Fixture spending' })).status).toBe(200);
    expect((await call('/api/recharge/chargeback', admin, { transactionId })).body.recoverableDebt).toBe(100);
    const before = app.state();
    for (const result of [await submit(), await review(pending.id, 'APPROVE'), await payoutCheck(approved.id)]) {
      expect(result).toMatchObject({ status: 409, body: { error: { code: 'WALLET_DEBT_BLOCKED' } } });
    }
    expect(app.state().withdrawalRequests).toEqual(before.withdrawalRequests);
    expect(balance()).toEqual(before.diamondWallets.local_buyer_1);
    const file = path.join(app.root, 'backend/data/storage.json');
    renameSync(file, file + '.held');
    mkdirSync(file);
    try { expect((await markPaid(approved.id, proof)).status).toBe(500); }
    finally { rmSync(file, { recursive: true }); renameSync(file + '.held', file); }
    const results = await Promise.all([markPaid(approved.id, proof), markPaid(approved.id, proof)]);
    for (const result of results) expect(result).toMatchObject({ status: 200, body: { ...proof, paidBy: 'local_admin', status: 'PAID' } });
    expect((await markPaid(approved.id, { ...proof, orderRef: 'other' })).status).toBe(409);
    expect((await cancel(approved.id)).status).toBe(409);
    expect((await review(approved.id, 'REJECT', 'Late')).status).toBe(400);
    expect(balance()).toMatchObject({ balance: 6000, frozenBalance: 3000 });
    expect((await review(pending.id, 'REJECT', 'Debt')).status).toBe(200);
    expect(balance().balance).toBe(9000);
    expect(balance().frozenBalance ?? 0).toBe(0);
    expect((await call(exchange, buyer, { diamondAmount: 101 })).body).toMatchObject({ coins: 101, repaidDebt: 100 });
    expect(app.state().wallets.local_buyer_1.balance).toBe(1);
    expect(app.state().wallets.local_buyer_1.recoverableDebt ?? 0).toBe(0);
    const next = await submit();
    expect(next.status).toBe(201);
    expect((await review(next.body.id, 'APPROVE', '', content)).status).toBe(200);
    expect((await markPaid(next.body.id, { ...proof, paidAt: Date.now() })).body.error.code).toBe('WITHDRAWAL_REFERENCE_USED');
    await app.restart();
    expect((await markPaid(approved.id, proof)).body.status).toBe('PAID');
    const state = app.state();
    expect(state.auditLogs.filter((a: { action: string }) => a.action === 'WITHDRAW_PAID')).toHaveLength(1);
    expect(state.assetLedgerEntries.filter((e: { category: string }) => e.category === 'WITHDRAW_SETTLE')).toHaveLength(1);
    expect(state.walletTransactions.filter((t: { type: string }) => t.type === 'WITHDRAW')).toHaveLength(1);
    expect(verifyLedgerInvariants(state).balanced).toBe(true);
    expect(() => validateSnapshot(state)).not.toThrow();
  }, 30000);

  it('guards the maximum, self-payment and previously settled legacy records without a second debit', async () => {
    expect((await credit('local_admin', 249999)).status).toBe(200);
    const max = await call(withdraw, admin, { diamondAmount: 249999 });
    expect(max.status).toBe(201);
    expect((await review(max.body.id, 'APPROVE', '', content)).status).toBe(200);
    expect((await payoutCheck(max.body.id)).body.error.code).toBe('WITHDRAWAL_SELF_PAYMENT');
    expect((await markPaid(max.body.id, { orderRef: 'self', paidAt: Date.now() })).status).toBe(403);
    await app.restart({}, () => {
      const state = app.state();
      const legacy = state.withdrawalRequests.find((w: { status: string }) => w.status === 'PAID');
      legacy.status = 'APPROVED';
      for (const k of ['paidAt', 'paidBy', 'orderRef', 'rules', 'policyId']) delete legacy[k];
      writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    const before = app.state();
    const legacy = before.withdrawalRequests.find((w: { rules?: object }) => !w.rules);
    expect((await payoutCheck(legacy.id)).status).toBe(409);
    expect((await markPaid(legacy.id, { orderRef: 'legacy', paidAt: Date.now() })).body.error.code).toBe('WITHDRAWAL_RECONCILIATION_REQUIRED');
    expect(app.state().assetLedgerEntries).toEqual(before.assetLedgerEntries);
    expect(balance()).toEqual(before.diamondWallets.local_buyer_1);
  }, 30000);

  it('lists only the signed-in owner’s requests with stable account-bound paging and public fields', async () => {
    expect((await call(withdraw, '')).status).toBe(401);
    const own = (await call(withdraw, buyer)).body;
    expect(own.items).toContainEqual(expect.objectContaining({ status: 'REJECTED', adminNote: 'Incorrect details' }));
    const base = { diamondAmount: 3000, payoutUsd: 20, feeUsd: 0, createdAt: 100 };
    await app.restart({}, () => {
      const state = app.state();
      const legacy = { ...base, userId: 'local_buyer_2', channel: 'manual', adminNote: 'internal',
        reviewedBy: 'operator', orderRef: 'private', paidBy: 'operator' };
      state.withdrawalRequests.push(
        { ...legacy, id: 'b', status: 'REJECTED', reviewedAt: 105 },
        { ...legacy, id: 'a', status: 'PAID', paidAt: 107, reviewedAt: 104 },
        { ...legacy, id: 'z', status: 'CANCELLED', createdAt: 102, cancelledAt: 103 },
      );
      writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    const response = await fetch(app.origin + withdraw + '?limit=2', { headers: { Authorization: 'Bearer ' + other } });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const first = await response.json();
    expect(first.items).toEqual([
      { ...base, id: 'z', status: 'CANCELLED', createdAt: 102, cancelledAt: 103 },
      { ...base, id: 'a', status: 'PAID', paidAt: 107, reviewedAt: 104 },
    ]);
    expect(first.nextCursor).toEqual(expect.any(String));
    const next = withdraw + '?limit=2&cursor=' + first.nextCursor;
    expect((await call(next, other)).body).toEqual({
      items: [{ ...base, id: 'b', status: 'REJECTED', reviewedAt: 105 }], nextCursor: null,
    });
    for (const token of [buyer, admin]) {
      expect(await call(next, token)).toMatchObject({ status: 400, body: { error: { code: 'WITHDRAWAL_PAGE_INVALID' } } });
      expect((await call(withdraw, token)).body.items.some((w: { id: string }) => ['a','b','z'].includes(w.id))).toBe(false);
    }
    for (const query of ['limit=0', 'limit=101', 'limit=2.5', 'cursor=bad', 'userId=local_buyer_1']) {
      expect((await call(withdraw + '?' + query, other)).status).toBe(400);
    }
  }, 30000);
});
