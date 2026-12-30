import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { adminGrantApp } from '../helpers/adminGrantApp.js';

describe.sequential('first admin grant', () => {
  let app: Awaited<ReturnType<typeof adminGrantApp>>;
  const email = 'buyer1@local.le3eb.invalid';
  const find = '/api/admin/users/admin-candidate';
  const grant = '/api/admin/users/local_buyer_1/grant-admin';
  const body = { email, roleTemplate: 'SUPPORT_ADMIN' };
  const call = async (url: string, token?: string, data?: object) => {
    const res = await fetch(app.origin + url, {
      method: data ? 'POST' : 'GET', body: data ? JSON.stringify(data) : undefined,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    });
    return { status: res.status, body: await res.json() };
  };
  const login = async (email: string) => {
    const result = await call('/api/auth/login', undefined, { email, password: LOCAL_SEED_PASSWORD });
    expect(result.status).toBe(200);
    return result.body;
  };
  let owner: string;
  beforeAll(async () => {
    app = await adminGrantApp();
    owner = (await login('admin@local.le3eb.invalid')).token;
  }, 60000);
  afterAll(async () => { await app?.stop(); }, 15000);

  it('requires a super admin for both steps and rejects self, other admins and invalid roles', async () => {
    for (const token of [(await login(email)).token, (await login('content-admin@local.le3eb.invalid')).token]) {
      expect((await call(find, token, { email })).status).toBe(403);
      expect((await call(grant, token, body)).status).toBe(403);
    }
    expect((await call(find, undefined, { email })).status).toBe(401);
    expect((await call(find, owner, { email: 'admin@local.le3eb.invalid' })).status).toBe(403);
    expect((await call(find, owner, { email: 'content-admin@local.le3eb.invalid' })).status).toBe(409);
    for (const invalid of [{ ...body, roleTemplate: 'SUPER_ADMIN' }, { ...body, roleTemplate: 'constructor' },
      { ...body, permissions: ['FINANCE_RECON'] }]) {
      expect((await call(grant, owner, invalid)).status).toBe(400);
    }
  });

  it('matches an exact mailbox, limits returned data and rechecks eligibility on submit', async () => {
    expect((await call(find, owner, { email: 'buyer1' })).status).toBe(400);
    expect((await call(find, owner, { email: 'other@local.le3eb.invalid' })).status).toBe(404);
    for (const name of ['buyer2', 'pubg', 'passwordless', 'closing']) {
      expect((await call(find, owner, { email: name + '@local.le3eb.invalid' })).status).toBe(409);
    }
    expect((await call(find, owner, { email: ' ' + email.toUpperCase() + ' ' })).body)
      .toEqual({ id: 'local_buyer_1', username: '[LOCAL] Buyer 1', email });
    expect((await call(grant, owner, { ...body, email: 'finance@local.le3eb.invalid' })).status).toBe(409);
    const status = '/api/admin/operations/users/local_buyer_1/account-status';
    for (const accountStatus of ['FROZEN', 'RISK_HOLD']) {
      expect((await call(status, owner, { accountStatus })).status).toBe(200);
      expect((await call(grant, owner, body)).status).toBe(409);
    }
    expect((await call(status, owner, { accountStatus: 'ACTIVE' })).status).toBe(200);
  });

  it('keeps a legacy member ineligible while their guild owner is frozen', async () => {
    const email = 'member@local.le3eb.invalid';
    expect((await call(find, owner, { email })).status).toBe(409);
    expect((await call('/api/admin/users/member/grant-admin', owner, { ...body, email })).status).toBe(409);
  });

  it('grants once, logs the action and requires a fresh password login before handling tickets', async () => {
    const old = await login(email);
    const ticket = await call('/api/tickets', (await login('buyer2@local.le3eb.invalid')).token,
      { subject: 'ORDER', body: 'Please check this order' });
    expect(ticket.status).toBe(201);
    expect((await call(grant, owner, body)).body).toEqual({ id: old.user.id, adminRoleTemplate: 'SUPPORT_ADMIN' });
    expect((await call(grant, owner, { ...body, roleTemplate: 'RISK_ADMIN' })).status).toBe(409);
    const url = '/api/admin/tickets/' + ticket.body.id;
    for (const token of [old.token, old.legacyToken]) {
      expect(token).toBeTruthy();
      expect((await call(url, token)).status).toBe(401);
    }
    expect(old.refreshToken).toBeTruthy();
    expect((await call('/api/auth/refresh', undefined, { refreshToken: old.refreshToken })).status).toBe(401);
    await app.restart();
    const support = await login(email);
    expect(support.user).toMatchObject({ role: 'ADMIN', permissions: ['TICKET_MANAGE'] });
    expect((await call(url + '/assign', support.token, {})).status).toBe(200);
    expect((await call(url + '/reply', support.token, { body: 'Checking now' })).status).toBe(201);
    expect((await call('/api/admin/finance/reconciliation', support.token)).status).toBe(403);
    expect((await call(grant, support.token, body)).status).toBe(403);
    const logs = app.state().auditLogs.filter((entry: { action: string }) => entry.action === 'ADMIN_ACCOUNT_GRANTED');
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ actorUserId: 'local_admin', targetId: old.user.id, targetType: 'user',
      metadata: { roleTemplate: 'SUPPORT_ADMIN' } });
  }, 30000);

  it.each([
    ['finance', 'FINANCE_ADMIN', ['FINANCE_RECON', 'RECHARGE_MANUAL']],
    ['risk', 'RISK_ADMIN', ['RISK_REVIEW', 'ORDER_OPERATE']],
    ['content', 'CONTENT_ADMIN', ['BANNER_MANAGE', 'COMPANION_REVIEW', 'REVIEW_MODERATE']],
  ] as const)('assigns the %s template and no other grants', async (id, roleTemplate, permissions) => {
    const mailbox = id + '@local.le3eb.invalid';
    expect((await call('/api/admin/users/' + id + '/grant-admin', owner, { roleTemplate, email: mailbox })).status).toBe(200);
    const session = await login(mailbox);
    expect(session.user.permissions).toEqual(permissions);
    expect((await call(grant, session.token, body)).status).toBe(403);
  });
});
