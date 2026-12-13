import { randomUUID } from 'node:crypto';
import { mkdirSync, renameSync, rmdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { ledgerFixture } from '../helpers/ledgerFixture.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { buildRefundTrace, verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import type { PersistedState } from '../../backend/domain/types.js';

it('authorizes gifts, rolls back failed persistence and reconciles concurrent retries across restarts', async () => {
  const app = await ledgerFixture();
  const file = path.join(app.root, 'backend/data/storage.json');
  const call = async (route: string, token = '', data?: object) => {
    const response = await fetch(app.origin + '/api/' + route, {
      method: data ? 'POST' : 'GET', body: data && JSON.stringify(data),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    });
    return { status: response.status, body: await response.json() };
  };
  const login = async (name: string) => (await call('auth/login', '', {
    email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  })).body.token;
  const body = { companionId: 'local_cp_pubg', giftId: 'star', unitPrice: 20, quantity: 2, requestId: randomUUID() };
  try {
    const buyer = await login('buyer1');
    const player = await login('pubg');
    const admin = await login('admin');
    const fc = await login('fc');
    const ff = await login('freefire');
    const content = await login('content-admin');
    const send = (patch = {}, token = buyer) => call('gifts/send', token, { ...body, ...patch });
    expect((await send({}, '')).status).toBe(401);
    expect((await send({}, player)).status).toBe(404);
    expect((await send({ companionId: 'local_buyer_1' })).status).toBe(404);
    expect((await send({ unitPrice: 1 })).status).toBe(409);
    expect((await send({ giftId: 'retired' })).status).toBe(409);
    for (const quantity of [0, 0.5, '2', -1, 100]) expect((await send({ quantity })).status).toBe(400);
    expect((await send({ diamondAmount: 2000 })).status).toBe(400);
    expect((await send({ quantity: 3 })).body.error.code).toBe('WALLET_INSUFFICIENT_BALANCE');
    const before: PersistedState = app.state();
    expect(before.conversations).toHaveLength(0);
    // Force atomic rename to fail in this disposable app only.
    renameSync(file, file + '.saved');
    mkdirSync(file);
    try { expect((await send()).status).toBeGreaterThanOrEqual(500); }
    finally { rmdirSync(file); renameSync(file + '.saved', file); }
    expect((await call('wallet/balance', buyer)).body.balance).toBe(50);
    expect((await call('conversations', player)).body).toHaveLength(0);
    const results = await Promise.all([send(), send(), send()]);
    expect(results.map(r => r.status).sort()).toEqual([200, 200, 201]);
    const { referenceId } = results[0].body;
    expect(results.every(r => r.body.referenceId === referenceId)).toBe(true);
    expect((await send({ quantity: 1, giftId: 'coffee', unitPrice: 5 })).status).toBe(409);
    const state: PersistedState = app.state();
    expect(verifyLedgerInvariants(state).balanced).toBe(true);
    expect(state.wallets.local_buyer_1.balance).toBe(10);
    expect(state.diamondWallets.local_player_pubg.balance).toBe(before.diamondWallets.local_player_pubg.balance + 40);
    const rows = state.walletTransactions.filter(tx => tx.referenceId === referenceId);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ type: 'GIFT_PAY', amount: -40, gift: { payment: { gifted: 30, purchased: 10 } } });
    expect(rows[0]).toMatchObject({ type: 'INCOME', currency: 'DIAMOND', amount: 40, gift: { giftIncomeUsd: 40 / 150 } });
    expect(rows[0].gift?.payment).toBeUndefined();
    expect((await call('dashboard/business', player)).body.giftIncomeUsd).toBe(40 / 150);
    expect((await call('conversations', player)).body[0]).toMatchObject({ unreadCount: 1, lastMessage: { gift: { quantity: 2 } } });
    expect(buildRefundTrace(state, 'receipt-0')?.downstream.gifts).toContainEqual(expect.objectContaining({
      giftId: referenceId, fundedByOriginLotCoins: 10, derivedDiamonds: 10, recipientUserId: 'local_player_pubg',
    }));
    await app.restart({}, () => {
      state.companions.find(c => c.id === 'local_cp_fc')!.region = 'tr';
      state.companions.find(c => c.id === 'local_cp_freefire')!.status = 'REJECTED';
      state.users.find(u => u.id === 'local_player_pubg')!.banModules = { POST: true };
      state.users.find(u => u.id === 'local_player_fc')!.accountStatus = 'RISK_HOLD';
      state.users.find(u => u.id === 'local_player_ff')!.accountStatus = 'FROZEN';
      state.users.find(u => u.id === 'local_content_admin')!.deletion = {
        requestId: randomUUID(), confirmedDiamonds: 0,
        assetSnapshot: { purchasedCoins: 0, giftedCoins: 0, diamonds: 0, revision: 'fixture' },
        requestedAt: Date.now(), executeAfter: Date.now() + 86400000,
      };
      state.relationships.push({ actorId: 'local_player_pubg', userId: 'local_admin', type: 'BLOCK', createdAt: Date.now() });
      writeFileSync(file, JSON.stringify(state));
    });
    for (const token of [fc, ff, content]) {
      expect(token).toBeTruthy();
      expect((await send({}, token)).status).toBe(401);
    }
    expect((await send({}, admin)).status).toBe(404);
    expect((await send()).body.referenceId).toBe(referenceId);
    expect((await send({ requestId: randomUUID(), companionId: 'local_cp_fc' })).status).toBe(404);
    expect((await send({ requestId: randomUUID(), companionId: 'local_cp_freefire' })).status).toBe(404);
    expect((await send({}, player)).status).toBe(403);
    expect((await call('recharge/chargeback', admin, { transactionId: 'receipt-0' })).status).toBe(200);
    expect((await send({ requestId: randomUUID() })).body.error.code).toBe('WALLET_PURCHASED_DEBT_BLOCKED');
    expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
  } finally { await app.stop(); }
}, 90000);
