import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

let app: Awaited<ReturnType<typeof isolatedApp>>;
let buyer: string, player: string, other: string;
const companionId = 'local_cp_pubg';
const call = async (path: string, token: string, data?: object) => {
  const res = await fetch(app.origin + '/api/' + path, {
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    method: data ? 'POST' : 'GET', body: JSON.stringify(data),
  });
  return { status: res.status, body: await res.json() };
};
beforeAll(async () => {
  app = await isolatedApp();
  [buyer, player, other] = await Promise.all(['buyer1', 'pubg', 'buyer2'].map(async name =>
    (await call('auth/login', '', { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token));
  const { policyId } = (await call('money/policy', buyer)).body;
  const charge = await call('recharge/create', buyer, { policyId, packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY' });
  expect((await call('recharge/verify', buyer, { orderId: charge.body.id, transactionId: randomUUID(), receipt: 'sandbox-ok', status: 'SUCCESS' })).status).toBe(200);
}, 60000);
afterAll(async () => app?.stop());

it('serializes new attempts but replays the original order without changing holds or ledger', async () => {
  const place = (requestId: string) => call('orders', buyer, { companionId, quantity: 1, requestId });
  const keys = [randomUUID(), randomUUID()];
  const results = await Promise.all(keys.map(place));
  expect(results.map(r => r.status).sort()).toEqual([201, 409]);
  const index = results.findIndex(r => r.status === 201);
  const original = results[index].body;
  expect(results[1 - index].body.error.code).toBe('ORDER_ALREADY_IN_PROGRESS');
  const snapshot = async () => {
    const state = app.state();
    return {
      balance: (await call('wallet/balance', buyer)).body, entries: state.assetLedgerEntries,
      transactions: state.walletTransactions, lots: state.assetLots, allocations: state.assetAllocationEdges,
    };
  };
  const before = await snapshot();
  expect(before.balance.frozenCoins).toBe(original.totalPrice);
  expect(before.entries.length).toBeGreaterThan(0);
  expect(await place(keys[index])).toEqual({ status: 200, body: original });
  expect(await place(randomUUID())).toMatchObject({ status: 409, body: { error: { code: 'ORDER_ALREADY_IN_PROGRESS' } } });
  expect(await call('orders', buyer, { companionId, quantity: 2, requestId: keys[index] }))
    .toMatchObject({ status: 409, body: { error: { code: 'ORDER_REQUEST_MISMATCH' } } });
  expect(await snapshot()).toEqual(before);
  expect(app.state().orders).toHaveLength(1);
  expect((await call('orders/' + original.id + '/cancel', buyer, {})).status).toBe(200);
});

it('reopens the same order chat for both parties after delisting without opening general chat', async () => {
  const placed = await call('orders', buyer, { companionId, quantity: 1 });
  expect(placed.status).toBe(201);
  const orderId = placed.body.id;
  const open = (token: string) => call('conversations', token, { orderId });
  const original = await open(buyer);
  expect(original.status).toBe(200);
  await app.restart({}, () => {
    const state = app.state();
    state.companions.find((row: { id: string }) => row.id === companionId).status = 'REJECTED';
    writeFileSync(join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
  });
  for (const token of [buyer, player]) expect(await open(token)).toMatchObject({ status: 200, body: { id: original.body.id } });
  expect((await open(other)).status).toBe(403);
  expect((await call('conversations', buyer, { companionId })).status).toBe(409);
}, 60000);
