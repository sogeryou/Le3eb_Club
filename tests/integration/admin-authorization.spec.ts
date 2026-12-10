import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

describe.sequential('admin authorization and wallet adjustment', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  let superAdmin: string, contentAdmin: string, buyer: string;
  const call = async (method: string, path: string, token?: string, data?: object) => {
    const response = await fetch(app.origin + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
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
    app = await isolatedApp();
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
    expect(applied.status).toBe(200);
    expect(balances()).toEqual({ coins: 5, diamonds: 2 });
  });
});
