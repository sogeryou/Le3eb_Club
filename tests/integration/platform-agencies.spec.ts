import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';

describe.sequential('platform-managed guilds', () => {
  let app: IsolatedApp;
  let admin: string, owner: string, other: string, player: string, buyer: string, staff: string;
  const base = '/api/admin/agencies';
  const input = { ownerId: 'local_buyer_1', name: 'First guild', intro: 'Local guild' };
  const call = async (url: string, token: string, data?: object, key: string = randomUUID()) => {
    const r = await fetch(app.origin + url, {
      method: data ? 'POST' : 'GET', body: data && JSON.stringify(data),
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, ...(token && { Authorization: 'Bearer ' + token }) },
    });
    return { status: r.status, body: await r.json() };
  };
  const login = async (name: string) => (await call('/api/auth/login', '', {
    email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  })).body;
  beforeAll(async () => {
    app = await isolatedApp();
    [admin, owner, other, player, buyer, staff] = await Promise.all(
      ['admin', 'buyer1', 'fc', 'pubg', 'buyer2', 'content-admin'].map(async name => (await login(name)).token));
  }, 30000);
  afterAll(async () => { await app?.stop(); });
  it('denies buyers and blocks self-creation even for players', async () => {
    for (const token of [buyer, staff, player]) expect((await call(base, token, input)).status).toBe(403);
    expect((await call('/api/agencies/me', buyer)).status).toBe(403);
    expect((await call('/api/agencies/search?q=club', buyer)).status).toBe(403);
    expect((await call('/api/agencies/applications', player, input)).status).toBe(403);
    expect((await call('/api/agencies/me', player)).body.allowedActions).not.toContain('CREATE_AGENCY');
    expect((await call(base, admin, { ...input, ownerId: 'local_admin' })).status).toBe(422);
  });
  it('appoints an owner exactly once, closes competing requests and persists one membership', async () => {
    const key = randomUUID();
    const first = await call(base, admin, input, key);
    expect(first.status).toBe(201);
    expect((await call(base, admin, input, key)).body).toEqual(first.body);
    expect((await call(base, admin, input)).status).toBe(409);
    expect((await login('buyer1')).user.agencyAccess).toBe('OWNER');
    expect((await call('/api/agencies/me', owner)).body.role).toBe('OWNER');
    const second = await call(base, admin, { ...input, name: 'Second guild', ownerId: 'local_player_fc' });
    expect(second.status).toBe(201);
    const join = (id: string, who: string) => call('/api/agencies/' + id + '/join-requests', who, {});
    expect((await join(first.body.id, buyer)).status).toBe(403);
    const a = await join(first.body.id, player);
    const b = await join(second.body.id, player);
    expect([a.status, b.status]).toEqual([201, 201]);
    const decision = (id: string, who: string) => call((who === admin ? base : '/api/agencies') +
      '/join-requests/' + id + '/decision', who, { action: 'APPROVE', expectedVersion: 1 });
    for (const token of [admin, other]) expect((await decision(a.body.applicationId, token)).status).toBe(403);
    expect((await decision(a.body.applicationId, owner)).status).toBe(200);
    expect((await decision(b.body.applicationId, other)).status).toBe(409);
    await app.restart();
    expect((await call('/api/agencies/me', player)).body.agency.id).toBe(first.body.id);
    const state = app.state();
    expect(state.agencyMemberships.filter((m: { userId: string; leftAt?: number }) =>
      m.userId === 'local_player_pubg' && !m.leftAt)).toHaveLength(1);
    expect(state.auditLogs.filter((l: { action: string }) => l.action === 'AGENCY_PROVISIONED')).toHaveLength(2);
  }, 30000);
});
