import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createAssetLedgerService, verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

it('reviews adjustments and refunds once, with atomic source-specific reversal and restart recovery', async () => {
  const app = await isolatedApp({ secondReviewer: true });
  const buyer = 'local_buyer_1', player = 'local_player_pubg';
  const file = join(app.root, 'backend/data/storage.json');
  const base = '/api/admin/finance/reviews';
  const call = async (path: string, token: string, body?: object, key: string = randomUUID()) => {
    const res = await fetch(app.origin + path, { method: body ? 'POST' : 'GET', headers: {
      Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Idempotency-Key': key,
    }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const login = async (name: string) => (await call('/api/auth/login', '', {
    email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  })).body.token;
  try {
    await app.restart({}, () => {
      const state = app.state();
      const ledger = createAssetLedgerService(state, () => {});
      ledger.recordAdminAdjust({ userId: buyer, coinDelta: 100, reason: 'fixture' });
      ledger.recordOrderComplete({ buyerUserId: buyer, companionUserId: player, orderId: 'paid', totalPrice: 7, settlementDiamonds: 5, held: false });
      state.orders.push({ id: 'paid', userId: buyer, companionId: 'local_cp_pubg', status: 'COMPLETED', totalPrice: 7,
        settlementDone: true, createdAt: 1, completedAt: 2, updatedAt: 2, quantity: 1, unitPrice: 10, serviceName: 'Test' });
      state.couponGrants.push({ id: 'coupon', userId: buyer, orderId: 'paid', templateId: 'test', status: 'USED', issuedAt: 1, usedAt: 2, expiresAt: 3 });
      ledger.recordGiftSend({ giftId: 'gift', senderUserId: buyer, recipientUserId: player, coinAmount: 10, diamondAmount: 6 });
      ledger.recordGiftSend({ giftId: 'taken', senderUserId: buyer, recipientUserId: 'local_player_fc', coinAmount: 10, diamondAmount: 6 });
      ledger.recordWithdrawalSettle({ userId: 'local_player_fc', withdrawalId: 'out', diamondAmount: 1, fromFrozen: false });
      writeFileSync(file, JSON.stringify(state));
    });
    const [admin, finance, other] = await Promise.all(['admin','second','content-admin'].map(login));
    const decide = (id: string, action = 'APPROVE', token = finance) => call(base + '/' + id + '/decision', token, { action, reason: 'Verified' });
    const request = (coins: number, sourceId = 'paid', token = admin) =>
      call(base + '/refunds', token, { coins, sourceId, kind: sourceId === 'paid' ? 'ORDER' : 'GIFT', reason: 'Test refund' });
    const adjust = (coinDelta: number, id = buyer, key: string = randomUUID()) =>
      call('/api/admin/operations/users/' + id + '/wallet-adjust', admin, { coinDelta, reason: 'Test adjustment' }, key);
    const balances = () => [app.state().wallets[buyer].balance, app.state().diamondWallets[player].balance];
    const original = balances();
    expect((await call(base, other)).status).toBe(403);
    expect((await request(1, 'paid', other)).status).toBe(403);
    expect((await request(1.5)).status).toBe(400);
    expect((await request(8)).status).toBe(409);
    const first = (await request(2)).body;
    expect(first.status).toBe('PENDING');
    expect((await decide(first.id, 'APPROVE', admin)).status).toBe(403);
    expect((await decide(first.id, 'WITHDRAW')).status).toBe(403);
    expect(balances()).toEqual(original);
    renameSync(file, file + '.held');
    mkdirSync(file);
    try { expect((await decide(first.id)).status).toBe(500); }
    finally { rmSync(file, { recursive: true }); renameSync(file + '.held', file); }
    expect((await call(base, admin)).body.items[0].status).toBe('PENDING');
    const replies = await Promise.all([decide(first.id), decide(first.id)]);
    expect(replies.map(r => r.body.returnedDiamonds)).toEqual([1,1]);
    expect(balances()).toEqual([75,10]);
    expect(app.state().couponGrants[0].status).toBe('USED');
    await app.restart();
    expect((await decide(first.id)).status).toBe(200);
    expect(balances()).toEqual([75,10]);
    const [a,b] = await Promise.all([request(5), request(5)]);
    const race = await Promise.all([decide(a.body.id), decide(b.body.id)]);
    expect(race.map(r => r.status).sort()).toEqual([200,409]);
    expect(race.find(r => r.status === 200)?.body.returnedDiamonds).toBe(4);
    expect(app.state().couponGrants[0]).toMatchObject({ status: 'EXPIRED', expiresAt: 3 });
    expect(balances()).toEqual([80,6]);
    expect((await request(1, 'taken')).body.status).toBe('VERIFY');
    expect((await decide((await request(5, 'gift')).body.id)).body.returnedDiamonds).toBe(3);
    expect(balances()).toEqual([85,3]);
    const key = randomUUID();
    const debit = (await adjust(-85, buyer, key)).body;
    expect((await adjust(-85, buyer, key)).body.id).toBe(debit.id);
    expect((await adjust(-84, buyer, key)).status).toBe(409);
    expect((await decide((await adjust(-1)).body.id)).status).toBe(200);
    expect((await decide(debit.id)).status).toBe(409);
    expect((await decide((await adjust(1, 'local_second')).body.id)).status).toBe(403);
    expect((await decide((await adjust(10)).body.id, 'WITHDRAW', admin)).body.status).toBe('WITHDRAWN');
    expect((await decide((await adjust(10)).body.id, 'REJECT')).body.status).toBe('REJECTED');
    expect(balances()).toEqual([84,3]);
    const voucherPath = '/api/admin/operations/users/local_buyer_2/voucher';
    const voucher = (await call(voucherPath, finance, { coins: 1_000_001, code: 'Verified grant' })).body;
    expect(voucher.status).toBe('PENDING');
    expect(app.state().wallets.local_buyer_2.balance).toBe(0);
    expect((await decide(voucher.id, 'APPROVE', other)).status).toBe(403);
    expect((await decide(voucher.id, 'APPROVE', admin)).status).toBe(200);
    expect((await decide(voucher.id, 'APPROVE', admin)).status).toBe(200);
    expect(app.state().wallets.local_buyer_2.balance).toBe(1_000_001);
    expect((await adjust(Number.MAX_SAFE_INTEGER)).status).toBe(400);
    const pending = (await request(5, 'gift')).body;
    const beforeHold = app.state().assetLedgerEntries.length;
    await app.restart({}, () => {
      const state = app.state();
      state.agencies.push({ id: 'team', publicId: '123456', ownerId: 'local_second', region: 'ar', status: 'ACTIVE',
        version: 1, createdAt: 1, profile: { name: 'Team', intro: '' } });
      for (const userId of [player, 'local_second']) state.agencyMemberships.push({ id: 'm-' + userId, userId, agencyId: 'team', joinedAt: 1 });
      writeFileSync(file, JSON.stringify(state));
    });
    expect((await decide(pending.id)).status).toBe(403);
    expect((await request(1, 'gift', finance)).status).toBe(403);
    expect(app.state().assetLedgerEntries.length).toBe(beforeHold);
    expect((await call(base + '/refunds', admin, { kind: 'ORDER', sourceId: 'paid', coins: 1, reason: ' ' })).status).toBe(400);
    expect((await call(base + '/refunds', admin, { kind: 'GIFT', sourceId: 'unknown', coins: 1, reason: 'Missing' })).status).toBe(404);
    await app.restart({}, () => {
      const state = app.state();
      state.agencies = [];
      state.agencyMemberships = [];
      state.users.find(u => u.id === player)!.accountStatus = 'FROZEN';
      writeFileSync(file, JSON.stringify(state));
    });
    expect((await decide(pending.id)).body.error.code).toBe('ACCOUNT_RESTRICTED');
    expect((await decide(pending.id)).status).toBe(409);
    expect(balances()).toEqual([84,3]);
    expect(app.state().assetLedgerEntries.length).toBe(beforeHold);
    await app.restart({}, () => {
      const state = app.state();
      const target = state.users.find(u => u.id === player)!;
      target.accountStatus = 'ACTIVE';
      target.region = 'tr';
      state.orders.push({ ...state.orders.find(o => o.id === 'paid'), id: 'missing-source' });
      writeFileSync(file, JSON.stringify(state));
    });
    expect((await request(1, 'gift')).body.holdReason).toBe('REGION_REVIEW');
    expect((await call(base + '/refunds', admin, { kind: 'ORDER', sourceId: 'missing-source', coins: 1, reason: 'Legacy' })).body.holdReason).toBe('SOURCE_UNVERIFIED');
    expect(app.state().assetLedgerEntries.length).toBe(beforeHold);
    const missing = app.state().financeReviews.find(r => r.sourceId === 'missing-source');
    const evidence = base + '/' + missing.id + '/evidence';
    expect((await call(evidence, other, { reference: 'doc-1' })).status).toBe(403);
    for (let i = 0; i < 2; i++) expect((await call(evidence, admin, { reference: 'doc-1' })).body.status).toBe('VERIFY');
    expect((await decide(missing.id)).status).toBe(409);
    expect(app.state().auditLogs.filter(a => a.action === 'FINANCE_EVIDENCE')).toHaveLength(1);
    await app.restart({}, () => {
      const state = app.state();
      state.users.find(u => u.id === player)!.region = state.users.find(u => u.id === buyer)!.region;
      state.auditLogs.unshift({ ...state.auditLogs[0], action: 'REGION_TRANSFER', targetType: 'user', targetId: buyer, timestamp: Date.now() });
      writeFileSync(file, JSON.stringify(state));
    });
    expect((await request(1, 'gift')).body.holdReason).toBe('REGION_REVIEW');
    expect(app.state().assetLedgerEntries.length).toBe(beforeHold);
    expect(app.state().auditLogs.filter(a => a.action === 'FINANCE_APPROVED' && a.targetId === first.id)).toHaveLength(1);
    expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
  } finally { await app.stop(); }
}, 120000);
