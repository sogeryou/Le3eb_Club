import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

async function request(origin: string, endpoint: string, status: number, token?: string, body?: object) {
  const response = await fetch(origin + endpoint, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body && JSON.stringify(body),
  });
  expect(response.status, endpoint).toBe(status);
  return response.json();
}

async function login(origin: string) {
  const { token } = await request(origin, '/api/auth/login', 200, undefined, {
    email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  });
  return token as string;
}

it('recovers an open order, frozen funds, spendable balance and wallet ledger from a copied backup', async () => {
  const backupDir = mkdtempSync(path.join(tmpdir(), 'le3eb-restore-drill-'));
  const backup = path.join(backupDir, 'storage.json');
  let source: Awaited<ReturnType<typeof isolatedApp>> | undefined;
  let recovered: Awaited<ReturnType<typeof isolatedApp>> | undefined;

  try {
    source = await isolatedApp();
    expect(await request(source.origin, '/ready', 200))
      .toMatchObject({ ok: true, redis: true, s3: null, storage: 'json' });
    const buyer = await login(source.origin);
    const policy = await request(source.origin, '/api/money/policy', 200);
    const packages = await request(source.origin, '/api/recharge/packages', 200);
    const pack = packages.find((entry: { amount: number }) => entry.amount === 1);
    const recharge = await request(source.origin, '/api/recharge/create', 200, buyer, {
      packageId: pack.id, paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId,
    });
    await request(source.origin, '/api/recharge/verify', 200, buyer, {
      orderId: recharge.id, transactionId: 'restore-drill', receipt: 'sandbox-ok', status: 'SUCCESS',
    });
    const order = await request(source.origin, '/api/orders', 201, buyer, {
      companionId: 'local_cp_pubg', quantity: 3,
    });
    const balance = await request(source.origin, '/api/wallet/balance', 200, buyer);
    const ledger = await request(source.origin, '/api/wallet/transactions', 200, buyer);
    expect(order).toMatchObject({ status: 'CREATED', totalPrice: 21 });
    expect(balance).toMatchObject({ balance: pack.coins - 21, frozenCoins: 21 });
    expect(ledger).not.toHaveLength(0);

    copyFileSync(path.join(source.root, 'backend/data/storage.json'), backup);
    await source.stop();
    source = undefined;

    recovered = await isolatedApp({ seeded: false, restoreFrom: backup });
    const restoredBuyer = await login(recovered.origin);
    const restoredOrders = await request(recovered.origin, '/api/orders', 200, restoredBuyer);
    expect(restoredOrders).toContainEqual(expect.objectContaining({
      id: order.id, status: 'CREATED', totalPrice: 21,
    }));
    expect(await request(recovered.origin, '/api/wallet/balance', 200, restoredBuyer)).toEqual(balance);
    expect(await request(recovered.origin, '/api/wallet/transactions', 200, restoredBuyer)).toEqual(ledger);

    await request(recovered.origin, `/api/orders/${order.id}/cancel`, 200, restoredBuyer, {});
    expect(await request(recovered.origin, '/api/wallet/balance', 200, restoredBuyer))
      .toMatchObject({ balance: pack.coins, frozenCoins: 0 });
  } finally {
    try { await Promise.all([source?.stop(), recovered?.stop()]); }
    finally { rmSync(backupDir, { recursive: true, force: true }); }
  }
}, 30_000);
