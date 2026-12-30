import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { seedLocal, LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { hashPassword } from '../../backend/auth/password.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

describe.sequential('regions: isolated server contract and asset transactions', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>; let temporary: string;
  let ar: string, tr: string, admin: string, content: string, unknown: string;
  const posts = [randomUUID(), randomUUID(), randomUUID()];
  const call = async (method: string, route: string, token?: string, body?: object) => {
    const response = await fetch(app.origin + route, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') };
  };
  const login = async (name: string) => (await call('POST', '/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token as string;
  beforeAll(async () => {
    temporary = mkdtempSync(path.join(tmpdir(), 'le3eb-region-fixture-'));
    const fixture = path.join(temporary, 'storage.json');
    await seedLocal(fixture, { NODE_ENV: 'test', LE3EB_LOCAL_SEED: '1' }, true);
    const state = JSON.parse(readFileSync(fixture, 'utf8'));
    for (const id of ['local_buyer_2', 'local_player_fc']) state.users.find((u: { id: string }) => u.id === id).region = 'tr';
    state.users.find((u: { id: string }) => u.id === 'local_player_ff').region = 'en';
    state.companions[1].region = 'tr'; state.companions[2].region = 'en';
    state.schemaVersion = 14; // Exercise opening balances on startup.
    state.companionGames = [];
    state.companionServices = [];
    state.wallets.local_buyer_1.balance = 100; state.wallets.local_buyer_1.giftedBalance = 30;
    state.diamondWallets.local_buyer_1.balance = 20;
    state.communityPosts = ['local_player_pubg', 'local_player_fc', 'local_player_ff'].map((userId, i) => ({ id: posts[i], clientId: randomUUID(), userId, content: 'Isolated community ' + i, gameId: null, timestamp: i + 1, imageMimes: ['image/png'], likedBy: [], comments: [] }));
    state.conversations = [{ id: 'legacy-cross-region', participants: ['local_buyer_1', 'local_player_fc'], messages: [{ sequence: 1, senderId: 'local_player_fc', content: 'Historical message', createdAt: 1 }], readThrough: {}, createdAt: 1 }];
    state.orders = [{ id: 'tr-order', userId: 'local_buyer_2', companionId: 'local_cp_fc', serviceName: 'Fixture', quantity: 1, unitPrice: 7, totalPrice: 7, status: 'CANCELLED', createdAt: 1 }];
    state.reviews = [{ id: 'tr-review', orderId: 'tr-order', userId: 'local_buyer_2', companionId: 'local_cp_fc', rating: 5, content: 'Fixture review', status: 'PENDING', createdAt: 1 }];
    state.withdrawalRequests = [{ id: 'tr-withdraw', userId: 'local_buyer_2', diamondAmount: 1, feeUsd: 0, payoutUsd: 0, channel: 'manual', status: 'PENDING', createdAt: 1 }];
    state.moderationReports = [{ id: 'tr-report', reporterUserId: 'local_buyer_2', targetType: 'USER', targetId: 'local_player_fc', reason: 'Fixture', status: 'PENDING', createdAt: 1 }];
    state.tickets = [{ id: 'tr-ticket', userId: 'local_buyer_2', subject: 'Fixture', body: 'Fixture only', status: 'OPEN', createdAt: 1, responses: [] }];
    state.homeBanners = ['ar', 'tr'].map((region, i) => ({ id: 'region-banner-' + i, region, title: region, order: i, target: { type: 'none' }, startsAt: null, endsAt: null, published: true, revision: 1, imageKey: randomUUID(), mime: 'image/png' }));
    // Seed one legacy unplaced account to verify unplaced isolation and one-time operations placement.
    state.users.push({ id: 'legacy_unplaced', username: 'Legacy unplaced', email: 'unknown@local.le3eb.invalid', passwordHash: await hashPassword(LOCAL_SEED_PASSWORD), role: 'USER', createdAt: 1, accountStatus: 'ACTIVE', gender: 'U', followCount: 0, lastLoginAt: 1 });
    state.wallets.legacy_unplaced = { userId: 'legacy_unplaced', balance: 0, lastUpdated: 1 };
    writeFileSync(fixture, JSON.stringify(state));
    app = await isolatedApp({ seeded: false, restoreFrom: fixture });
    [ar, tr, admin, content, unknown] = await Promise.all(['buyer1', 'buyer2', 'admin', 'content-admin', 'unknown'].map(login));
  }, 30000);
  afterAll(async () => { if (app) await app.stop(); if (temporary) rmSync(temporary, { recursive: true, force: true }); });

  it('places accounts via single country field, multi-signal fallback, and default region + review without blocking registration', async () => {
    const readCode = async (email: string) => {
      let code = '';
      await expect.poll(() => {
        try {
          const entry = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').find(line => line.includes('auth_email_code') && line.includes(email));
          code = entry ? JSON.parse(entry).code : '';
        } catch { /* wait for log flush */ }
        return code;
      }, { timeout: 5000 }).toMatch(/^\d{6}$/);
      return code;
    };

    // 1) Explicit country wins over residence proxies; forged signals rejected.
    const body = { email: 'diaspora@local.le3eb.invalid', username: 'Diaspora', password: LOCAL_SEED_PASSWORD, country: 'SY', region: 'tr',
      regionSignals: { platform: 'android', systemLanguage: 'tr', storeCountry: 'TR', simCountry: 'TR', timezone: 'Europe/Istanbul' } };
    expect((await call('POST', '/api/auth/register', undefined, body)).status).toBe(201);
    const token = await login('diaspora');
    expect((await call('GET', '/api/regions/me', token)).body.region).toBe('ar');
    expect((await call('POST', '/api/auth/login', undefined, { email: body.email, password: LOCAL_SEED_PASSWORD, regionSignals: { platform: 'web', ipCountry: 'TR' } })).status).toBe(422);
    expect((await call('POST', '/api/auth/login', undefined, { email: body.email, password: LOCAL_SEED_PASSWORD, regionSignals: { platform: 'ios', simCountry: 'TR' } })).status).toBe(422);
    const stored = app.state().users.find((u: { email: string }) => u.email === body.email);
    expect(stored.country).toBe('SY'); expect(stored.regionDecision.signals).not.toHaveProperty('ip');

    // 2) Welcome completion with country='ZZ' + Turkish systemLanguage -> multi-signal places in 'tr'.
    const trEmail = 'zz-signal-tr@local.le3eb.invalid';
    await call('POST', '/api/auth/email-code/send', undefined, { email: trEmail });
    const trProof = await call('POST', '/api/auth/welcome/email', undefined, { email: trEmail, code: await readCode(trEmail) });
    expect(trProof.status).toBe(200);
    const trDone = await call('POST', '/api/auth/welcome/complete', trProof.body.ticket, {
      username: 'SignalTR', gender: 'M', genderConfirmed: true, useDefaultAvatar: true, country: 'ZZ', birthDate: '2000-01-01',
      regionSignals: { platform: 'web', systemLanguage: 'tr-TR', timezone: 'Europe/Istanbul' },
    });
    expect(trDone.status).toBe(201);
    expect((await call('GET', '/api/regions/me', trDone.body.token)).body.region).toBe('tr');

    // 3) Welcome completion with country='ZZ' + neutral signals -> NEVER blocks registration; assigns default 'en' + queues ops review.
    const fallbackEmail = 'zz-default-fallback@local.le3eb.invalid';
    await call('POST', '/api/auth/email-code/send', undefined, { email: fallbackEmail });
    const fbProof = await call('POST', '/api/auth/welcome/email', undefined, { email: fallbackEmail, code: await readCode(fallbackEmail) });
    expect(fbProof.status).toBe(200);
    const fbDone = await call('POST', '/api/auth/welcome/complete', fbProof.body.ticket, {
      username: 'FallbackUser', gender: 'F', genderConfirmed: true, useDefaultAvatar: true, country: 'ZZ', birthDate: '2000-01-01',
      regionSignals: { platform: 'web', systemLanguage: 'en-US', timezone: 'UTC' },
    });
    expect(fbDone.status).toBe(201);
    expect((await call('GET', '/api/regions/me', fbDone.body.token)).body.region).toBe('en');
    const fbStored = app.state().users.find((u: { email: string }) => u.email === fallbackEmail);
    expect(fbStored).toMatchObject({ country: 'ZZ', region: 'en', regionReviewRequired: true });
    expect(fbStored.regionDecision.reason).toBe('default-fallback-review');

    // 4) Email-code login (non-prod new account) ALSO places immediately with default fallback + review.
    const codeEmail = 'email-code-new@local.le3eb.invalid';
    await call('POST', '/api/auth/email-code/send', undefined, { email: codeEmail });
    const codeDone = await call('POST', '/api/auth/email-code/login', undefined, { email: codeEmail, code: await readCode(codeEmail), username: 'CodeNewUser' });
    expect(codeDone.status).toBe(200);
    expect((await call('GET', '/api/regions/me', codeDone.body.token)).body.region).toBe('en');
    expect(app.state().users.find((u: { email: string }) => u.email === codeEmail)).toMatchObject({ region: 'en', regionReviewRequired: true });
  });
  it('filters companion lists, rankings, games, details, query overrides and unknown accounts', async () => {
    for (const [token, id] of [[ar, 'local_cp_pubg'], [tr, 'local_cp_fc']] as const) {
      expect((await call('GET', '/api/companions?region=en', token)).body.map((r: { id: string }) => r.id)).toEqual([id]);
      expect((await call('GET', '/api/companions/rankings', token)).body.map((r: { companionId: string }) => r.companionId)).toEqual([id]);
      expect((await call('GET', '/api/games', token)).body.filter((g: { onlineCompanions: number }) => g.onlineCompanions > 0)).toHaveLength(1);
    }
    expect((await call('GET', '/api/companions/local_cp_fc', ar)).status).toBe(404);
    expect((await call('POST', '/api/orders', ar, { companionId: 'local_cp_fc' })).status).toBe(404);
    expect((await call('GET', '/api/companions?region=ar', unknown)).body).toEqual([]);
    expect((await call('GET', '/api/companions', ar)).cache).toContain('no-store');
  });
  it('isolates community feed, profiles, post IDs, images, comments and banners', async () => {
    expect((await call('GET', '/api/community/posts', ar)).body.map((p: { id: string }) => p.id)).toEqual([posts[0]]);
    for (const route of ['/api/community/posts/' + posts[1], '/api/community/posts/' + posts[1] + '/images/0', '/api/community/people/local_player_fc']) expect((await call('GET', route, ar)).status).toBe(404);
    expect((await call('POST', '/api/community/posts/' + posts[1] + '/comments', ar, { clientId: randomUUID(), content: 'Cross-region' })).status).toBe(404);
    expect((await call('GET', '/api/home/banners', ar)).body.map((b: { title: string }) => b.title)).toEqual(['ar']);
    expect((await call('GET', '/api/home/banners/region-banner-1/image', ar)).status).toBe(404);
    expect((await call('GET', '/api/community/posts', unknown)).body).toEqual([]);
  });
  it('keeps legacy conversations readable but refuses writes and new cross-region conversations', async () => {
    const page = await call('GET', '/api/conversations/legacy-cross-region/messages', ar);
    expect(page.body.conversation.readOnly).toBe(true); expect(page.body.messages[0].content).toBe('Historical message');
    expect((await call('POST', '/api/conversations/legacy-cross-region/messages', ar, { content: 'Denied', clientId: randomUUID() })).status).toBe(403);
    expect((await call('POST', '/api/conversations', tr, { companionId: 'local_cp_pubg' })).status).toBe(403);
  });
  it('supports permission-controlled region filtering before admin pagination', async () => {
    for (const route of ['/api/admin/operations/users', '/api/admin/companions', '/api/admin/orders', '/api/admin/reviews', '/api/admin/operations/withdrawals', '/api/admin/operations/reports', '/api/admin/tickets', '/api/admin/home-banners']) {
      const result = await call('GET', route + '?region=tr&pageSize=1', admin);
      expect(result.status, route).toBe(200);
      expect(Array.isArray(result.body) ? result.body.length : result.body.items.length, route).toBe(1);
      const arResult = await call('GET', route + '?region=en', admin);
      if (!route.endsWith('/users') && !route.endsWith('/companions')) expect(Array.isArray(arResult.body) ? arResult.body.length : arResult.body.items.length, route).toBe(0);
    }
    expect((await call('GET', '/api/admin/regions/change-requests', content)).status).toBe(403);
    expect((await call('GET', '/api/admin/regions/review-queue', ar)).status).toBe(403);
  });
  it('reviews one service region without bypassing the account transfer boundary', async () => {
    const row = app.state().companions.find((c: { id: string }) => c.id === 'local_cp_fc');
    const route = '/api/admin/companions/local_cp_fc/service-region';
    const body = { serviceLanguage: 'tr', reason: 'Verified service language', expectedUpdatedAt: row.updatedAt };
    expect((await call('POST', route, ar, body)).status).toBe(403);
    expect((await call('POST', route, admin, { ...body, serviceLanguage: 'ar' })).status).toBe(409);
    expect((await call('POST', route, admin, body)).status).toBe(200);
    expect(app.state().companions.find((c: { id: string }) => c.id === row.id)).toMatchObject({ region: 'tr', serviceLanguage: 'tr' });
  });
  it('filters unplaced reviews, paginates the queue and requires permission and reason to place once', async () => {
    const queue = await call('GET', '/api/admin/regions/review-queue?region=unplaced&pageSize=1', admin);
    expect(queue.body.total).toBe(1); expect(queue.body.items[0].email).toBe('unknown@local.le3eb.invalid');
    const id = queue.body.items[0].id; const route = '/api/admin/regions/users/' + id + '/placement';
    expect((await call('GET', '/api/admin/regions/review-queue?pageSize=1&page=2', admin)).body.items).toHaveLength(1);
    expect((await call('POST', route, content, { region: 'en', reason: 'Verified by operator' })).status).toBe(403);
    expect((await call('POST', route, admin, { region: 'en', reason: '' })).status).toBe(422);
    expect((await call('POST', route, admin, { region: 'en', reason: 'Verified by operator' })).status).toBe(200);
    expect((await call('GET', '/api/regions/me', unknown)).body.region).toBe('en');
    expect((await call('POST', route, admin, { region: 'tr', reason: 'Bypass attempt' })).status).toBe(409);
    expect((await call('GET', '/api/admin/regions/review-queue?region=unplaced', admin)).body.total).toBe(0);
    expect(app.state().auditLogs.some((a: { action: string; targetId: string }) => a.action === 'REGION_PLACE' && a.targetId === id)).toBe(true);
  });
  it('holds and releases a single balance', async () => {
    const created = await call('POST', '/api/orders', ar, { companionId: 'local_cp_pubg', requestId: 'region-split-order', quantity: 1 });
    expect(created.status).toBe(201); expect(created.body).not.toHaveProperty("coinSplit");
    const held = (await call('GET', '/api/wallet/balance', ar)).body;
    expect(held).toMatchObject({ balance: 93, frozenCoins: 7 });
    expect((await call('POST', '/api/orders/' + created.body.id + '/cancel', ar)).status).toBe(200);
    expect((await call('GET', '/api/wallet/balance', ar)).body).toMatchObject({ balance: 100, frozenCoins: 0 });
  });
  it('rejects legacy submissions and decisions, and protects both transfer steps', async () => {
    const input = { target: 'tr', reason: 'Test community transfer', waiveDiamonds: true, acknowledgedAssetLoss: true, expectedRevision: '0'.repeat(64) };
    expect((await call('POST', '/api/regions/change-requests', ar, input)).status).toBe(403);
    expect((await call('POST', '/api/admin/regions/change-requests/legacy/decision', admin, { decision: 'APPROVE' })).status).toBe(403);
    for (const step of ['preview', 'confirm']) {
      const url = '/api/admin/regions/users/local_buyer_1/transfer/' + step;
      for (const token of [ar, content]) expect((await call('POST', url, token, { target: 'tr' })).status).toBe(403);
      expect((await call('POST', url, admin, {})).status).toBe(422);
    }
    expect((await call('GET', '/api/regions/me', ar)).body.region).toBe('ar');
  });

  it('commits a signed preview once, including region, audit and assets', async () => {
    const url = '/api/admin/regions/users/local_buyer_1/transfer/';
    const input = { target: 'tr', reason: 'Operator checked assets' };
    const preview = await call('POST', url + 'preview', admin, input);
    expect(preview.body).toMatchObject({ coins: 100, targetCoins: 100, diamonds: 20 });
    const { token, expiresAt } = preview.body;
    const decision = { ...input, token, expiresAt, confirmed: true };
    const route = url + 'confirm';
    expect((await call('POST', route, admin, { ...decision, confirmed: false })).status).toBe(422);
    expect((await call('POST', route, admin, { ...decision, target: 'en' })).status).toBe(409);
    const store = path.join(app.root, 'backend/data/storage.json'); renameSync(store, store + '.held'); mkdirSync(store);
    try { expect((await call('POST', route, admin, decision)).status).toBe(500); }
    finally { rmSync(store, { recursive: true }); renameSync(store + '.held', store); }
    expect((await call('GET', '/api/regions/me', ar)).body.region).toBe('ar');
    expect((await call('POST', route, admin, decision)).status).toBe(200);
    expect((await call('POST', route, admin, decision)).status).toBe(422);
    const logs = app.state().auditLogs.filter((a: {action: string}) => a.action === 'REGION_TRANSFER');
    expect(logs).toHaveLength(1);
    expect(logs[0].metadata).toMatchObject({ from: 'ar', target: 'tr', coins: 100, targetCoins: 100, diamonds: 20, diamondsAfter: 0 });
    await app.restart();
    expect((await call('GET', '/api/regions/me', ar)).body.region).toBe('tr');
  }, 30000);

  it('preserves chargeback debt, blocks all new spending including gifts, surfaces debt in admin APIs, and unlocks after repayment', async () => {
    const email = 'debt-buyer@local.le3eb.invalid';
    expect((await call('POST', '/api/auth/register', undefined, { email, username: 'Debt Buyer', password: LOCAL_SEED_PASSWORD, country: 'TR' })).status).toBe(201);
    const debtToken = await login('debt-buyer');
    const debtUser = app.state().users.find((u: { email: string }) => u.email === email);

    const policy = (await call('GET', '/api/money/policy')).body;
    const packages = (await call('GET', '/api/recharge/packages')).body;
    const pkg = packages[0];
    const recharge = await call('POST', '/api/recharge/create', debtToken, { packageId: pkg.id, paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    expect(recharge.status).toBe(200);
    const txId = 'cb_tx_' + randomUUID();
    const verified = await call('POST', '/api/recharge/verify', debtToken, { orderId: recharge.body.id, transactionId: txId, status: 'SUCCESS', receipt: 'sandbox-ok' });
    expect(verified.status).toBe(200);
    const rechargedCoins = verified.body.coins as number;

    const preOrder = await call('POST', '/api/orders', debtToken, { companionId: 'local_cp_fc', quantity: 2, requestId: 'debt-pre-spend-1' });
    expect(preOrder.status).toBe(201);
    const chargeback = await call('POST', '/api/recharge/chargeback', admin, { transactionId: txId });
    expect(chargeback.status).toBe(200);
    const expectedDebt = preOrder.body.totalPrice as number;
    expect(chargeback.body).toMatchObject({
      status: 'REFUNDED',
      recoverableDebt: expectedDebt, currentBalance: -expectedDebt,
    });

    // Wallet balance API exposes debt and spending block; refund ledger & risk event are preserved.
    const bal = await call('GET', '/api/wallet/balance', debtToken);
    expect(bal.body).toMatchObject({ balance: -expectedDebt, recoverableDebt: expectedDebt, spendingBlockedByDebt: true });
    expect(app.state().walletTransactions.some((t: { userId: string; type: string; amount: number }) => t.userId === debtUser.id && t.type === 'REFUND' && t.amount === -rechargedCoins)).toBe(true);
    expect(app.state().riskEvents.some((e: { type: string; relatedEntityId: string }) => e.type === 'NEGATIVE_BALANCE' && e.relatedEntityId === recharge.body.id)).toBe(true);

    const blockedOrder = await call('POST', '/api/orders', debtToken, { companionId: 'local_cp_fc', quantity: 1, requestId: 'debt-blocked-order' });
    expect(blockedOrder.status).toBe(409);
    expect(blockedOrder.body.error.code).toBe('WALLET_DEBT_BLOCKED');

    // Admin APIs (user list, user detail, finance reconciliation) all expose the debt.
    const adminList = await call('GET', '/api/admin/operations/users?q=' + encodeURIComponent(email), admin);
    expect(adminList.body.items[0]).toMatchObject({ coins: -expectedDebt, recoverableDebt: expectedDebt });
    const adminDetail = await call('GET', '/api/admin/operations/users/' + debtUser.id, admin);
    expect(adminDetail.body.wallet).toMatchObject({ balance: -expectedDebt, recoverableDebt: expectedDebt });
    const recon = await call('GET', '/api/admin/finance/reconciliation', admin);
    expect(recon.body.summary.debtUsers).toBeGreaterThanOrEqual(1);
    expect(recon.body.summary.totalDebtCoins).toBeGreaterThanOrEqual(expectedDebt);

    const repayOrder = await call('POST', '/api/recharge/create', debtToken, { packageId: pkg.id, paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    expect((await call('POST', '/api/recharge/verify', debtToken, { orderId: repayOrder.body.id, transactionId: 'repay_' + randomUUID(), status: 'SUCCESS', receipt: 'sandbox-ok' })).status).toBe(200);
    expect((await call('GET', '/api/wallet/balance', debtToken)).body).toMatchObject({ recoverableDebt: 0, spendingBlockedByDebt: false });
    expect(app.state().walletTransactions.some((t: { userId: string; type: string; amount: number }) => t.userId === debtUser.id && t.type === 'REFUND' && t.amount === -rechargedCoins)).toBe(true);
    expect((await call('POST', '/api/orders/' + preOrder.body.id + '/cancel', debtToken)).status).toBe(200);
    const unlockedOrder = await call('POST', '/api/orders', debtToken, { companionId: 'local_cp_fc', quantity: 1, requestId: 'debt-unlocked-order' });
    expect(unlockedOrder.status).toBe(201);
    expect(unlockedOrder.body).not.toHaveProperty("coinSplit");
  });

  it('uses the same regional quote for display, purchase and conversion, and blocks a transfer while payment is pending', async () => {
    await app.restart({ REGION_PRICES_JSON: JSON.stringify({ tr: { rechargeAmountsUsd: [5, 2], coinsPerUsd: 67, sandboxChannelFeeUsd: 0.1 } }) });
    const buyer = await login('buyer1');
    const operator = await login('admin');
    const global = (await call('GET', '/api/money/policy')).body;
    const local = (await call('GET', '/api/money/policy', buyer)).body;
    const packages = (await call('GET', '/api/recharge/packages', buyer)).body;
    expect(packages).toContainEqual(expect.objectContaining({ id: 'usd_2', coins: 127 }));
    expect(JSON.stringify((await call('GET', '/api/wallet/balance', buyer)).body)).not.toMatch(/purchased|gifted|coinSplit/i);
    const route = '/api/admin/regions/users/local_buyer_1/transfer/';
    const input = { target: 'en', reason: 'Regional quote verification' };
    const preview = await call('POST', route + 'preview', operator, input);
    expect(preview.body).toMatchObject({ coins: 100, targetCoins: 157 });
    const { token, expiresAt } = preview.body;
    const purchase = (policyId: string) => call('POST', '/api/recharge/create', buyer, { packageId: 'usd_2', paymentMethod: 'GOOGLE_PAY', policyId });
    expect((await purchase(global.policyId)).status).toBe(409);
    expect((await purchase(local.policyId)).body).toMatchObject({ coins: 127, status: 'PENDING' });
    expect((await call('POST', route + 'preview', operator, input)).status).toBe(409);
    expect((await call('POST', route + 'confirm', operator, { ...input, token, expiresAt, confirmed: true })).status).toBe(409);
  }, 30000);
});
