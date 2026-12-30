import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR } from '../../shared/agency.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';
import type { PersistedState } from '../../backend/domain/types.js';

describe.sequential('Card 8 • region transfer requires a formally ended membership', () => {
  let app: IsolatedApp;
  let admin: string, owner: string, buyer: string, second: string, other: string;
  let agency: string;
  const agencies = '/api/agencies';
  const regions = '/api/admin/regions/users/';
  const memberId = 'local_buyer_1';
  const ownerId = 'local_player_pubg';
  const input = { target: 'tr', reason: 'Operator confirmed' };
  const approve = { action: 'APPROVE', expectedVersion: 1 };
  const post = async (url: string, token?: string, data?: object, method = 'POST') => {
    const res = await fetch(app.origin + url, { method, headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID(),
    }, body: data && JSON.stringify(data) });
    return { status: res.status, body: await res.json() };
  };
  const quote = async (id: string) => {
    const result = await post(regions + id + '/transfer/preview', admin, input);
    expect(result.status).toBe(200);
    return { ...input, token: result.body.token, expiresAt: result.body.expiresAt, confirmed: true };
  };
  const blocked = async (id: string, confirmation: object) => {
    const before = app.state();
    for (const [route, body] of [
      ['transfer/preview', input], ['transfer/confirm', confirmation], ['placement', { region: 'tr', reason: 'Review' }],
    ] as const) {
      expect(await post(regions + id + '/' + route, admin, body)).toMatchObject({
        status: 409, body: { error: { code: REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR } },
      });
    }
    expect(app.state()).toEqual(before);
  };
  const join = async (token: string) => {
    const request = await post(agency + '/join-requests', token);
    const result = await post(agencies + '/join-requests/' + request.body.applicationId + '/decision', owner, approve);
    expect(result.status).toBe(200);
  };
  beforeAll(async () => {
    // Existing self-service installations retain their application workflow during migration.
    app = await isolatedApp({ env: { AGENCY_CREATION_POLICY: 'self-service' }, seeded: true });
    [admin, owner, buyer, second, other] = await Promise.all(['admin', 'pubg', 'buyer1', 'fc', 'buyer2'].map(async name =>
      (await post('/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token));
  }, 90000);
  afterAll(async () => { await app?.stop(); });

  it('rechecks a valid signed preview after creation and prevents placement bypass and unauthorized probes', async () => {
    const confirmation = await quote(ownerId);
    const create = await post(agencies + '/applications', owner, { name: 'Local agency', intro: '' });
    expect((await post('/api/admin/agencies/create-applications/' + create.body.applicationId + '/decision', admin, approve)).status).toBe(200);
    agency = agencies + '/' + app.state().agencies[0].id;
    await blocked(ownerId, confirmation);
    expect((await post(regions + ownerId + '/transfer/preview', buyer, input)).status).toBe(403);
    expect((await post('/api/regions/change-requests', owner, input)).body.error.code).toBe('REGION_REQUEST_DISABLED');
    expect((await post('/api/admin/regions/change-requests/legacy/decision', admin, approve)).body.error.code).toBe('REGION_REQUEST_DISABLED');
  });

  it('blocks after joining, while awaiting either reviewer, after refusal, appeal and withdrawal, then permits transfer during cooldown', async () => {
    const confirmation = await quote(memberId);
    await join(buyer);
    await blocked(memberId, confirmation);
    const submit = async () => (await post(agency + '/leave-requests', buyer, { reasonCode: 'OTHER', note: 'Leaving' })).body.requestId;
    const first = agencies + '/leave-requests/' + await submit();
    await blocked(memberId, confirmation);
    expect((await post(first + '/decision', owner, { ...approve, action: 'REJECT', reason: 'Stay' })).status).toBe(200);
    await blocked(memberId, confirmation);
    expect((await post(first + '/appeal', buyer, { expectedVersion: 2, note: 'Please review' })).status).toBe(200);
    await blocked(memberId, confirmation);
    expect((await post(first + '/withdraw', buyer, { expectedVersion: 3 })).status).toBe(200);
    await blocked(memberId, confirmation);
    const id = await submit();
    expect((await post(agencies + '/leave-requests/' + id + '/decision', owner, approve)).status).toBe(200);
    await blocked(memberId, confirmation);
    expect((await post('/api/admin/agencies/leave-requests/' + id + '/decision', admin,
      { ...approve, expectedVersion: 2, escalation: 'OWNER_APPROVED' })).status).toBe(200);
    const term = app.state().agencyMemberships.find((m: { userId: string }) => m.userId === memberId);
    expect(term.cooldownUntil).toBeGreaterThan(Date.now());
    expect((await post(regions + memberId + '/transfer/confirm', admin, await quote(memberId))).status).toBe(200);
    expect(app.state().agencyMemberships).toContainEqual(term);
  });

  it('allows transfer before admission and prevents subsequent cross-region approval', async () => {
    const request = await post(agency + '/join-requests', other);
    expect(request.status).toBe(201);
    const id = 'local_buyer_2';
    expect((await post(regions + id + '/transfer/confirm', admin, await quote(id))).status).toBe(200);
    expect((await post(agencies + '/join-requests/' + request.body.applicationId + '/decision', owner, approve)).body.error.code)
      .toBe('AGENCY_REGION_MISMATCH');
  });

  it('still blocks an unplaced member with an unavailable owner and releases a removed member', async () => {
    const id = 'local_player_fc';
    const confirmation = await quote(id);
    await join(second);
    const restart = (reset: boolean) => app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state: PersistedState = JSON.parse(readFileSync(file, 'utf8'));
      state.users.find(u => u.id === ownerId)!.accountStatus = reset ? 'ACTIVE' : 'FROZEN';
      state.users.find(u => u.id === id)!.region = reset ? 'ar' : undefined;
      writeFileSync(file, JSON.stringify(state));
    });
    await restart(false);
    await blocked(id, confirmation);
    await restart(true);
    const term = app.state().agencyMemberships.find((m: { userId: string }) => m.userId === id);
    expect((await post(agency + '/members/' + term.id, owner, undefined, 'DELETE')).status).toBe(200);
    expect((await quote(id)).target).toBe('tr');
  }, 30000);

  it('keeps both owners blocked after handover until dissolution ends their terms', async () => {
    const id = 'local_player_fc';
    const confirmation = await quote(id);
    await join(second);
    const term = app.state().agencyMemberships.find((m: { userId: string; leftAt?: number }) => m.userId === id && m.leftAt == null);
    const base = '/api/admin/agencies/' + term.agencyId;
    expect((await post(base + '/transfer-owner', admin, { targetUserId: id, targetMembershipId: term.id,
      expectedVersion: 1, reason: 'Hand over' })).status).toBe(200);
    await blocked(id, confirmation);
    expect((await post(regions + ownerId + '/transfer/preview', admin, input)).body.error.code)
      .toBe(REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR);
    expect((await post(base + '/dissolve', admin, { expectedVersion: 2, reason: 'Close agency' })).status).toBe(200);
    for (const userId of [id, ownerId]) expect((await quote(userId)).target).toBe('tr');
  });
});
