import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AgencyEntrySchema, AgencyProfileChangeSchema, AgencyPlayerApplicationSchema, AgencyJoinRequestSchema,
} from '../../shared/agency.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';
import type { PersistedState } from '../../backend/domain/types.js';

describe.sequential('Card 5 • shared review queues', () => {
  let app: IsolatedApp;
  let admin: string, owner: string, buyer: string, second: string, content: string;
  let agencyId: string;
  const root = '/api/agencies';
  const create = root + '/applications';
  const queue = '/api/admin/agencies/create-applications';
  const call = async (method: string, url: string, token?: string, data?: object, key: string = randomUUID()) => {
    const res = await fetch(app.origin + url, { method, headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json', 'Idempotency-Key': key,
    }, body: data && JSON.stringify(data) });
    return { status: res.status, cache: res.headers.get('Cache-Control'), body: await res.json().catch(() => null) };
  };
  const get = (url: string, token?: string) => call('GET', url, token);
  const entry = async (token: string) => AgencyEntrySchema.parse((await get(root + '/me', token)).body);
  const upload = async (token: string, purpose: string) => {
    const { body } = await call('POST', '/api/uploads/signed', token, { purpose, mime: 'image/png' });
    const result = await fetch(app.origin + body.url, { method: 'PUT',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'image/png' }, body: Buffer.from('89504e470d0a1a0a', 'hex') });
    expect(result.status).toBe(204);
    return body.key as string;
  };
  const restart = (edit: (s: PersistedState) => void) => app.restart({}, () => {
    const file = path.join(app.root, 'backend/data/storage.json');
    const state = JSON.parse(readFileSync(file, 'utf8'));
    edit(state);
    writeFileSync(file, JSON.stringify(state));
  });
  const decision = { action: 'APPROVE', expectedVersion: 1 };
  const reject = { action: 'REJECT', expectedVersion: 1, reason: 'Please revise' };
  const adminRoot = '/api/admin/agencies';
  const join = () => root + '/' + agencyId + '/join-requests';
  const review = (id: string, platform = false) => (platform ? adminRoot : root) + '/join-requests/' + id + '/decision';
  const edits = adminRoot + '/profile-changes';
  const edit = () => root + '/' + agencyId + '/profile-changes';
  beforeAll(async () => {
    // Existing self-service installations retain their application workflow during migration.
    app = await isolatedApp({ env: { AGENCY_CREATION_POLICY: 'self-service' }, seeded: true });
    [admin, owner, buyer, second, content] = await Promise.all(
      ['admin', 'pubg', 'buyer1', 'fc', 'content-admin'].map(async name =>
        (await call('POST', '/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token));
    const first = await call('POST', create, owner, { name: 'Original', intro: '', coverKey: await upload(owner, 'agency_cover') });
    expect((await call('POST', queue + '/' + first.body.applicationId + '/decision', admin, decision)).status).toBe(200);
    agencyId = (await entry(owner)).agency!.id;
  }, 90000);
  afterAll(async () => { await app?.stop(); });

  it('rejects unauthorized, stale, expired and self decisions and shares one rejection', async () => {
    const own = (await call('POST', join(), admin)).body.applicationId;
    expect((await call('POST', review(own, true), admin, decision)).body.error.code).toBe('AGENCY_SELF_REVIEW_FORBIDDEN');
    const id = (await call('POST', join(), buyer)).body.applicationId;
    expect((await get(join(), second)).status).toBe(403);
    expect((await get(adminRoot + '/join-requests', content)).status).toBe(403);
    expect((await call('POST', review(id), second, decision)).status).toBe(403);
    expect((await call('POST', review(id, true), content, decision)).status).toBe(403);
    expect((await call('POST', review(id), owner, { ...reject, reason: ' ' })).status).toBe(422);
    expect((await call('POST', review(id), owner, { ...decision, expectedVersion: 4 })).status).toBe(409);
    const result = await call('POST', review(id), owner, reject, 'reject-join');
    expect(AgencyJoinRequestSchema.parse(result.body).decision).toMatchObject({ source: 'OWNER', reason: reject.reason });
    expect((await call('POST', review(id), owner, reject, 'reject-join')).body).toEqual(result.body);
    expect((await call('POST', review(id, true), admin, decision)).status).toBe(409);
    expect((await entry(buyer)).latestApplication?.decision).toEqual(result.body.decision);
    await restart(s => { s.agencyApplications!.find(r => r.id === own)!.expiresAt = 2; });
    expect((await call('POST', review(own), owner, decision)).status).toBe(409);
    expect((await get(join() + '?status=EXPIRED', owner)).body.items[0].allowedActions).toEqual([]);
  }, 30000);

  it('revalidates eligibility and permits one of two simultaneous approvals', async () => {
    const id = (await call('POST', join(), buyer)).body.applicationId;
    const lock = await call('POST', create, buyer, { name: 'Competing', intro: '' });
    expect((await call('POST', review(id), owner, decision)).body.error.code).toBe('AGENCY_CREATION_PENDING');
    await call('POST', create + '/' + lock.body.applicationId + '/withdraw', buyer, { expectedVersion: 1 });
    for (const [url, token] of [[join(), owner], [adminRoot + '/join-requests', admin]]) {
      const page = (await get(url + '?status=PENDING_REVIEW', token)).body;
      expect(AgencyJoinRequestSchema.parse(page.items[0])).toMatchObject({ applicationId: id, allowedActions: ['APPROVE', 'REJECT'] });
    }
    const race = await Promise.all([call('POST', review(id), owner, decision), call('POST', review(id, true), admin, decision)]);
    expect(race.map(r => r.status).sort()).toEqual([200, 409]);
    expect((await entry(buyer)).role).toBe('MEMBER');
    expect((await entry(owner)).agency!.memberCount).toBe(2);
    expect((await entry(owner)).owner!.pending.joinRequests).toBe(0);
    const row = (await get(join() + '?status=APPROVED', owner)).body.items[0];
    expect(row.decision.source).toBe(race[0].status === 200 ? 'OWNER' : 'PLATFORM');
    expect(row.allowedActions).toEqual([]);
  });

  it('keeps player decisions synchronized without changing membership', async () => {
    const term = (await entry(buyer)).membership;
    const submitted = await call('POST', '/api/player/applications', buyer, {
      type: 'FIRST_PLAYER', gameId: 'ludo', rulesAccepted: true, rulesVersion: 'v1', policyVersion: 'pol_v1',
      gameDetails: { introduction: 'A detailed introduction', screenshotKeys: [await upload(buyer, 'player_game_screenshot')] },
      presentation: { coverIntro: 'Welcome', coverImageKey: await upload(buyer, 'player_cover') },
      services: [{ name: 'Duo', description: 'Friendly games', unit: 'hour', unitPrice: 10 }],
    });
    expect(submitted.status).toBe(201);
    const ownerQueue = root + '/' + agencyId + '/player-applications';
    const adminQueue = '/api/admin/player/applications';
    const first = AgencyPlayerApplicationSchema.parse((await get(ownerQueue, owner)).body.items[0]);
    expect(first.membershipId).toBe(term!.membershipId);
    expect((await get(adminQueue, content)).body.items[0]).toMatchObject({ applicationId: first.applicationId, agencyId });
    expect((await entry(owner)).owner!.pending.playerApplications).toBe(1);
    const url = '/api/player/applications/' + first.applicationId + '/decision';
    const race = await Promise.all([call('POST', url, owner, reject), call('POST', url, content, decision)]);
    expect(race.map(r => r.status).sort()).toEqual([200, 409]);
    for (const [route, token] of [[ownerQueue, owner], [adminQueue, content]]) {
      const row = (await get(route, token)).body.items[0];
      expect(row.decision.source).toBe(race[0].status === 200 ? 'OWNER' : 'PLATFORM');
      expect(row.allowedActions).toEqual([]);
      expect((await get(route + '?status=PENDING_REVIEW', token)).body.items).toHaveLength(0);
    }
    expect((await entry(buyer)).membership).toEqual(term);
    expect((await entry(owner)).owner!.pending.playerApplications).toBe(0);
  });

  it('keeps approved data live until official review and protects rejected covers', async () => {
    const before = (await entry(owner)).agency!;
    const profile = { name: 'Revised', intro: 'New intro', coverKey: await upload(owner, 'agency_cover') };
    expect((await call('POST', edit(), buyer, profile)).status).toBe(403);
    expect((await call('POST', edit(), owner, { ...profile, coverKey: await upload(buyer, 'agency_cover') })).status).toBe(422);
    const result = await call('POST', edit(), owner, profile, 'edit-once');
    const row = AgencyProfileChangeSchema.parse(result.body);
    expect((await call('POST', edit(), owner, profile, 'edit-once')).body).toEqual(row);
    expect((await call('POST', edit(), owner, profile)).body.error.code).toBe('AGENCY_PROFILE_CHANGE_PENDING');
    expect((await entry(buyer)).agency).toEqual(before);
    expect((await entry(owner)).owner!.profileChange).toEqual(row);
    expect((await get(edits, content)).status).toBe(403);
    const listed = AgencyProfileChangeSchema.parse((await get(edits, admin)).body.items[0]);
    expect(listed.previousProfile!.name).toBe(before.name);
    expect(listed.allowedActions).toEqual(['APPROVE', 'REJECT']);
    const url = edits + '/' + row.changeId + '/decision';
    const cover = row.profile.coverUrl!;
    expect((await get(cover)).status).toBe(404);
    expect((await get(cover, buyer)).status).toBe(404);
    expect((await get(cover, admin)).cache).toContain('no-store');
    expect((await get(cover, owner)).status).toBe(200);
    expect((await call('POST', url, owner, decision)).status).toBe(403);
    expect((await call('POST', url, content, decision)).status).toBe(403);
    expect((await call('POST', url, admin, { ...decision, expectedVersion: 8 })).status).toBe(409);
    expect((await call('POST', url, admin, reject)).status).toBe(200);
    expect((await get(cover, owner)).status).toBe(404);
    expect((await entry(owner)).owner!.profileChange!.decision!.reason).toBe(reject.reason);
    expect((await entry(buyer)).agency).toEqual(before);
    const next = (await call('POST', edit(), owner, profile)).body;
    const approve = edits + '/' + next.changeId + '/decision';
    const race = await Promise.all([call('POST', approve, admin, decision), call('POST', approve, admin, decision)]);
    expect(race.map(r => r.status).sort()).toEqual([200, 409]);
    expect((await get(cover)).status).toBe(200);
    expect((await get(before.coverUrl!)).status).toBe(404);
    expect((await entry(buyer)).agency).toMatchObject({ name: profile.name, publicId: before.publicId, owner: before.owner });
    expect((await entry(owner)).owner!.profileChange).toBeNull();
  });

  it('keeps existing cover if omitted and fails closed on stale owner terms or platform self review', async () => {
    const before = (await entry(owner)).agency!;
    const row = (await call('POST', edit(), owner, { name: 'Third', intro: '' })).body;
    expect(row.profile.coverUrl).toBe(before.coverUrl);
    const url = edits + '/' + row.changeId + '/decision';
    await restart(s => {
      const user = s.users.find(u => u.id === 'local_player_pubg')!;
      user.role = 'ADMIN';
      user.adminRoleTemplate = 'SUPER_ADMIN';
    });
    expect((await call('POST', url, owner, decision)).body.error.code).toBe('AGENCY_SELF_REVIEW_FORBIDDEN');
    await restart(s => { s.agencyMemberships!.find(m => m.userId === 'local_player_pubg')!.id = 'another-term'; });
    expect((await call('POST', url, admin, decision)).status).toBe(403);
    expect((await entry(buyer)).agency!.name).toBe(before.name);
  }, 30000);
});
