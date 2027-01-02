import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createAssetLedgerService, verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { validateSnapshot } from '../../scripts/pg-import.js';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { confirmedPayout, payoutEnv } from '../helpers/payoutFixture.js';

it.each(['INCOME_RECOVER', 'INCOME_RELEASE'])('keeps disputed income under review across concurrent receipts, risk and confirmed transfer returns %s', async kind => {
  const app = await isolatedApp({ seeded: true, env: payoutEnv, secondReviewer: true });
  const call = async (path: string, token: string, body?: object, key = randomUUID()) => {
    const res = await fetch(app.origin + path, { method: body ? 'POST' : 'GET', headers: {
      Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Idempotency-Key': key,
    }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const login = async (name: string) => (await call('/api/auth/login', '', {
    email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  })).body.token;
  const queue = '/api/admin/operations/withdrawals';
  const buyer = 'local_buyer_2', recipient = 'local_buyer_1';
  const transactionId = 'mock-purchase';
  const store = '/api/admin/finance/store-refunds';
  const event = { transactionId, channel: 'APPLE_PAY', eventId: 'mock-event', executed: true, fullRefund: true };
  try {
    await app.restart({}, () => {
      const state = app.state();
      const ledger = createAssetLedgerService(state, () => {});
      state.rechargeOrders.push({ id: 'r', userId: buyer, transactionId, amount: 1, coins: 15000,
        packageId: 'p', paymentMethod: 'APPLE_PAY', status: 'SUCCESS', timestamp: Date.now() });
      ledger.recordRecharge({ userId: buyer, rechargeOrderId: 'r', amount: 15000, description: 'Test' });
      ledger.recordGiftSend({ senderUserId: buyer, recipientUserId: recipient, giftId: 'gift', coinAmount: 15000, diamondAmount: 12000 });
      ledger.recordAdminAdjust({ userId: recipient, diamondDelta: 3000, reason: 'Unrelated' });
      writeFileSync(join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    const [admin, user, content] = await Promise.all(['admin','buyer1','content-admin'].map(login));
    const submit = () => call('/api/wallet/withdraw-requests', user, { ...confirmedPayout, diamondAmount: 3000 });
    const action = (id: string, name: string, body: object = {}) => call(queue + '/' + id + '/' + name, admin, body);
    const approve = (id: string) => action(id, 'review', { decision: 'APPROVE' });
    const risk = (accountStatus: string) => call('/api/admin/operations/users/' + recipient + '/account-status', admin, { accountStatus });
    const sent = (await submit()).body.id, approved = (await submit()).body.id, pending = (await submit()).body.id;
    for (const id of [sent, approved]) expect((await approve(id)).status).toBe(200);
    const orderRef = 'mock-transfer';
    expect((await action(sent, 'mark-paid', { orderRef, paidAt: Date.now() })).body.status).toBe('IN_TRANSIT');
    expect((await call(store, content, event)).status).toBe(403);
    const responses = await Promise.all([call(store, admin, event), call(store, admin, event)]);
    expect(responses.map(r => r.status).sort()).toEqual([200,201]);
    const check = () => {
      const state = app.state();
      expect(state.diamondWallets[recipient]).toMatchObject({ balance: 3000, frozenBalance: 12000 });
      expect(state.wallets[buyer].balance).toBe(-15000);
      expect(verifyLedgerInvariants(state).balanced).toBe(true);
    };
    check();
    const list = await call(queue, admin);
    expect(list.body.items.filter((w: { refundIncomeReview?: boolean }) => w.refundIncomeReview)).toHaveLength(3);
    for (const result of [await submit(), await approve(pending), await action(approved, 'payout-check'),
      await call('/api/wallet/exchange', user, { diamondAmount: 100 })]) {
      expect(result).toMatchObject({ status: 409, body: { error: { code: 'REFUND_INCOME_REVIEW' } } });
    }
    const reviews = '/api/admin/finance/reviews';
    const request = await call(reviews + '/refunds', admin, { kind: 'GIFT', sourceId: 'gift', coins: 100, reason: 'Test' });
    expect(request.body).toMatchObject({ status: 'VERIFY', holdReason: 'INCOME_UNAVAILABLE' });
    const decision = await call(reviews + '/' + request.body.id + '/decision', await login('second'), { action: 'APPROVE', reason: 'Check' });
    expect(decision.status).toBe(409);
    check();
    expect((await risk('RISK_HOLD')).status).toBe(200);
    const returned = () => action(sent, 'confirm-return', { orderRef, reason: 'Returned', confirmation: 'RETURNED' });
    const pair = await Promise.all([returned(), returned()]);
    for (const r of pair) expect(r.body.status).toBe('FAILED_RETURNED');
    expect((await action(sent, 'confirm-paid', { orderRef, confirmation: 'RECEIVED' })).status).toBe(409);
    expect((await action(pending, 'review', { decision: 'REJECT', note: 'Review' })).status).toBe(200);
    expect((await action(approved, 'fail-unsent', { confirmation: 'NOT_SENT', reason: 'Not sent' })).status).toBe(200);
    check();
    expect((await risk('ACTIVE')).status).toBe(200);
    await app.restart();
    const fresh = await login('admin');
    expect((await call(store, fresh, event)).status).toBe(200);
    check();
    expect(app.state().assetLedgerEntries.filter((e: { category: string }) => e.category === 'REFUND_INCOME_HOLD')).toHaveLength(4);
    const [item] = (await call(reviews, fresh)).body.incomeCases;
    expect(item).toMatchObject({ frozen: 12000, canRecover: true });
    const key = randomUUID();
    const input = { kind, purchaseId: 'r', incomeLotId: item.incomeLotId, reason: 'Investigated' };
    const post = (token: string) => call(reviews + '/income', token, input, key);
    expect((await post(await login('content-admin'))).status).toBe(403);
    const [first,replay] = await Promise.all([post(fresh),post(fresh)]);
    expect(first.body.id).toBe(replay.body.id);
    expect(first.body.status).toBe('PENDING');
    check();
    const review = (token: string) => call(reviews + '/' + first.body.id + '/decision', token, { action: 'APPROVE', reason: 'Confirmed' });
    expect((await review(fresh)).status).toBe(403);
    expect((await call(reviews + '/income', fresh, input)).status).toBe(409);
    const other = await login('second');
    for (const result of await Promise.all([review(other),review(other)])) expect(result.body.status).toBe('APPROVED');
    await app.restart();
    expect((await post(await login('admin'))).body.status).toBe('APPROVED');
    expect((await review(await login('second'))).body.status).toBe('APPROVED');
    expect((await call(reviews, await login('admin'))).body.incomeCases).toEqual([]);
    const final = app.state();
    expect(final.diamondWallets[recipient]).toMatchObject({ balance: kind === 'INCOME_RELEASE' ? 15000 : 3000 });
    expect(final.diamondWallets[recipient].frozenBalance ?? 0).toBe(0);
    expect(final.systemNotifications.filter((n: {kind:string}) => n.kind.startsWith('INCOME_'))).toHaveLength(1);
    expect(verifyLedgerInvariants(final).balanced).toBe(true);
    expect(() => validateSnapshot(app.state())).not.toThrow();
  } finally { await app.stop(); }
}, 90000);
