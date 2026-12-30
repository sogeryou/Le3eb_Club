import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

describe.sequential('notification preferences', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  const path = '/api/notifications/preferences';
  const call = async (method: string, route: string, token?: string, data?: unknown) => {
    const response = await fetch(app.origin + route, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
    });
    return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') };
  };
  const login = async (account: string) => {
    const result = await call('POST', '/api/auth/login', undefined, { email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD });
    expect(result.status).toBe(200);
    return result.body.token as string;
  };
  beforeAll(async () => { app = await isolatedApp(); }, 120_000);
  afterAll(async () => { await app?.stop(); });

  it('defaults to all on, saves per account, and reads the same from a second session', async () => {
    const buyer = await login('buyer1');
    const allOn = { message: true, order: true, system: true, post: true };
    expect((await call('GET', path)).status).toBe(401);
    const first = await call('GET', path, buyer);
    expect(first).toMatchObject({ status: 200, body: allOn, cache: 'private, no-store' });

    const saved = await call('PUT', path, buyer, { order: false, post: false });
    expect(saved).toMatchObject({ status: 200, body: { ...allOn, order: false, post: false } });
    // One switch at a time leaves the others as they were.
    expect((await call('PUT', path, buyer, { post: true })).body).toEqual({ ...allOn, order: false });

    for (const bad of [{}, { order: 'no' }, { order: false, sms: true }]) {
      expect((await call('PUT', path, buyer, bad)).status).toBe(422);
    }
    expect((await call('GET', path, buyer)).body).toEqual({ ...allOn, order: false });

    // Another device signs in to the same account; another account is untouched.
    expect((await call('GET', path, await login('buyer1'))).body).toEqual({ ...allOn, order: false });
    expect((await call('GET', path, await login('buyer2'))).body).toEqual(allOn);
  });

  it('keeps the inbox rows of a switched-off category', async () => {
    const buyer = await login('buyer1');
    const player = await login('pubg');
    const policy = await call('GET', '/api/money/policy');
    const recharge = await call('POST', '/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.body.policyId });
    await call('POST', '/api/recharge/verify', buyer, { orderId: recharge.body.id, transactionId: 'notification-preferences', receipt: 'sandbox-ok', status: 'SUCCESS' });
    expect((await call('GET', path, buyer)).body.order).toBe(false);
    const order = await call('POST', '/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
    expect(order.status).toBe(201);
    expect((await call('POST', `/api/orders/${order.body.id}/accept`, player)).status).toBe(200);
    const rows = (await call('GET', '/api/notifications/system?includeOrders=true', buyer)).body as { orderId?: string; orderEvent?: string; read: boolean }[];
    expect(rows.filter(row => row.orderId === order.body.id).map(row => [row.orderEvent, row.read]))
      .toEqual(expect.arrayContaining([['ACCEPTED', false], ['CREATED', false]]));
  });
});
