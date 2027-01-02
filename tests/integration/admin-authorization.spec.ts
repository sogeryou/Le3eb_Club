import { approveFixture } from '../helpers/financeReview.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

describe.sequential('admin authorization and wallet adjustment', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  let superAdmin: string, contentAdmin: string, buyer: string;
  const call = async (method: string, path: string, token?: string, data?: object) => {
    const response = await fetch(app.origin + path, {
      method, headers: { 'Idempotency-Key': crypto.randomUUID(), 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    return { status: response.status, body: await response.json() };
  };
  const login = async (email: string) => {
    const result = await call('POST', '/api/auth/login', undefined, { email, password: LOCAL_SEED_PASSWORD });
    expect(result.status).toBe(200);
    return result.body.token as string;
  };
  const user = (id: string) => app.state().users.find((entry: { id: string }) => entry.id === id);
  const roleTemplate = (target: string, token: string, template: string) =>
    call('POST', `/api/admin/users/${target}/role-template`, token, { roleTemplate: template });
  const adjust = (body: object) =>
    call('POST', '/api/admin/operations/users/local_buyer_1/wallet-adjust', superAdmin, { reason: 'test', ...body });
  const balances = () => ({
    coins: app.state().wallets.local_buyer_1.balance as number,
    diamonds: app.state().diamondWallets.local_buyer_1.balance as number,
  });

  beforeAll(async () => {
    app = await isolatedApp({ secondReviewer: true });
    superAdmin = await login('admin@local.le3eb.invalid');
    contentAdmin = await login('content-admin@local.le3eb.invalid');
    buyer = await login('buyer1@local.le3eb.invalid');
  }, 30_000);
  afterAll(async () => { if (app) await app.stop(); }, 10_000);

  it('does not let a non-super admin raise its own role', async () => {
    expect((await roleTemplate('local_content_admin', contentAdmin, 'SUPER_ADMIN')).status).toBe(403);
    expect(user('local_content_admin').adminRoleTemplate).toBe('CONTENT_ADMIN');
  });

  it('does not let a non-super admin change another admin', async () => {
    expect((await roleTemplate('local_admin', contentAdmin, 'CONTENT_ADMIN')).status).toBe(403);
    expect(user('local_admin').adminRoleTemplate).toBe('SUPER_ADMIN');
  });

  it('does not let a super admin change its own role', async () => {
    expect((await roleTemplate('local_admin', superAdmin, 'CONTENT_ADMIN')).status).toBe(403);
    expect(user('local_admin').adminRoleTemplate).toBe('SUPER_ADMIN');
  });

  it('lets a super admin change another admin', async () => {
    const changed = await roleTemplate('local_content_admin', superAdmin, 'FINANCE_ADMIN');
    expect(changed.status).toBe(200);
    expect(user('local_content_admin').permissions).toEqual(['FINANCE_RECON', 'RECHARGE_MANUAL']);
    expect((await roleTemplate('local_content_admin', superAdmin, 'CONTENT_ADMIN')).status).toBe(200);
  });

  it('limits the content directory and both audit views to projected fields', async () => {
    const path = '/api/admin/operations/users';
    const identity = { id: 'local_buyer_1', username: '[LOCAL] Buyer 1' };
    expect((await call('GET', path + '?q=local_buyer_1', contentAdmin)).body.items).toEqual([identity]);
    expect((await call('GET', path + '?q=buyer1%40local.le3eb.invalid', contentAdmin)).body.total).toBe(0);
    expect((await call('GET', path + '/' + identity.id, contentAdmin)).body).toEqual({ user: identity });
    expect((await call('GET', path + '/' + identity.id, superAdmin)).body.user.email).toBe('buyer1@local.le3eb.invalid');
    expect((await roleTemplate('local_content_admin', superAdmin, 'CONTENT_ADMIN')).status).toBe(200);
    const dash = (await call('GET', '/api/admin/dashboard', contentAdmin)).body;
    expect(dash.me).not.toHaveProperty('email');
    expect(dash.metrics).not.toHaveProperty('ordersDisputed');
    const logs = (await call('GET', '/api/admin/audit-logs', contentAdmin)).body.items;
    for (const entries of [logs, dash.latestAuditLogs]) {
      expect(entries.length).toBeGreaterThan(0);
      for (const row of entries) expect(Object.keys(row).sort()).toEqual(['action', 'actorUserId', 'id', 'targetType', 'timestamp']);
    }
    expect((await call('GET', '/api/admin/audit-logs/export', contentAdmin)).status).toBe(403);
  });

  it('uses the live role for ticket handling and revokes it immediately on reassignment', async () => {
    const created = await call('POST', '/api/tickets', buyer, { subject: 'ORDER', body: 'Help with a match' });
    expect(created.status).toBe(201);
    const url = '/api/admin/tickets/' + created.body.id;
    const change = (name: string) => roleTemplate('local_content_admin', superAdmin, name);
    expect((await change('constructor')).status).toBe(400);
    expect((await call('GET', url, contentAdmin)).status).toBe(403);
    expect((await change('SUPPORT_ADMIN')).status).toBe(200);
    try {
      expect(user('local_content_admin').permissions).toEqual(['TICKET_MANAGE']);
      const response = await call('GET', url, contentAdmin);
      expect(response.body).toMatchObject({ userId: 'local_buyer_1', username: '[LOCAL] Buyer 1' });
      expect(response.body).not.toHaveProperty('email');
      for (const path of ['dashboard', 'audit-logs', 'operations/users/local_buyer_1', 'operations/reports', 'reports/overview']) {
        expect((await call('GET', '/api/admin/' + path, contentAdmin)).status).toBe(403);
      }
      expect((await call('POST', url + '/assign', contentAdmin, {})).status).toBe(200);
      expect((await call('POST', url + '/reply', contentAdmin, { body: 'Checking now' })).status).toBe(201);
      expect((await call('POST', url + '/resolve', contentAdmin, {})).status).toBe(200);
      expect((await change('RISK_ADMIN')).status).toBe(200);
      expect((await call('GET', url, contentAdmin)).status).toBe(403);
      expect((await call('GET', '/api/admin/reports/recharge-risk', contentAdmin)).status).toBe(200);
      expect((await call('GET', '/api/admin/reports/overview', contentAdmin)).status).toBe(403);
    } finally {
      expect((await change('CONTENT_ADMIN')).status).toBe(200);
    }
  });

  it('requires the risk permission to freeze accounts or edit profiles', async () => {
    const freeze = await call('POST', '/api/admin/operations/users/local_buyer_2/account-status', contentAdmin,
      { accountStatus: 'FROZEN' });
    expect(freeze.status).toBe(403);
    const rename = await call('POST', '/api/admin/operations/users/local_buyer_2/profile', contentAdmin,
      { username: 'renamed by content admin' });
    expect(rename.status).toBe(403);
    expect(user('local_buyer_2')).toMatchObject({ username: '[LOCAL] Buyer 2' });
    expect(user('local_buyer_2').accountStatus).not.toBe('FROZEN');
  });

  it('rejects wallet deltas that are not whole finite numbers', async () => {
    for (const coinDelta of ['abc', 1.5, Infinity, '1e400', null, true]) {
      const result = await adjust({ coinDelta });
      expect(result.status, String(coinDelta)).toBe(400);
    }
    expect((await adjust({ diamondDelta: 'abc' })).status).toBe(400);
    expect(balances()).toEqual({ coins: 0, diamonds: 0 });
    expect((await call('GET', '/api/wallet/balance', buyer)).body.balance).toBe(0);
  });

  it('applies coin and diamond changes together or not at all', async () => {
    const result = await adjust({ coinDelta: 5, diamondDelta: -1 });
    expect(result.status).toBe(400);
    expect(balances()).toEqual({ coins: 0, diamonds: 0 });
    const applied = await adjust({ coinDelta: 5, diamondDelta: 2 });
    expect(applied.status).toBe(202);
    expect(balances()).toEqual({ coins: 0, diamonds: 0 });
    await approveFixture(app.origin, applied.body.id);
    expect(balances()).toEqual({ coins: 5, diamonds: 2 });
  });
});
