import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AgencyEntrySchema, AgencyLeaveRequestSchema, AgencyAdminConfigSchema, AGENCY_LEAVE_OWNER_TIMEOUT_MS,
} from '../../shared/agency.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';
import type { PersistedState } from '../../backend/domain/types.js';

describe.sequential('Card 6 • voluntary leave and cooldown', () => {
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
  beforeAll(async () => {
    // Existing self-service installations retain their application workflow during migration.
    app = await isolatedApp({ env: { AGENCY_CREATION_POLICY: 'self-service' }, seeded: true });
    [admin, owner, buyer, second, content] = await Promise.all(
      ['admin', 'pubg', 'buyer1', 'fc', 'content-admin'].map(async name =>
        (await call('POST', '/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token));
    const first = await call('POST', create, owner, { name: 'Original', intro: '' });
    expect((await call('POST', queue + '/' + first.body.applicationId + '/decision', admin, decision)).status).toBe(200);
    agencyId = (await entry(owner)).agency!.id;
  }, 90000);
  afterAll(async () => { await app?.stop(); });

  const leave = () => root + '/' + agencyId + '/leave-requests';
  const queueUrl = adminRoot + '/leave-requests';
  const config = adminRoot + '/config';
  const submit = (token = buyer, key = randomUUID() as string) =>
    call('POST', leave(), token, { reasonCode: 'OTHER', note: 'My exit' }, key);
  const act = (id: string, token: string, input: object, action = 'decision', key = randomUUID() as string) =>
    call('POST', (token === admin || token === content ? adminRoot : root) + '/leave-requests/' + id + '/' + action, token, input, key);
  const enroll = async (token = buyer) => {
    const request = await call('POST', join(), token);
    expect((await call('POST', review(request.body.applicationId), owner, decision)).status).toBe(200);
    return (await entry(token)).membership!.membershipId;
  };
  const final = { ...decision, expectedVersion: 2, escalation: 'OWNER_APPROVED' };

  it('checks authority, duplicate requests, withdrawal and owner refusal before escalation', async () => {
    expect((await submit(owner)).body.error.code).toBe('AGENCY_OWNER_CANNOT_LEAVE');
    expect((await submit(second)).status).toBe(409);
    await enroll();
    const initial = (await submit()).body.requestId;
    expect((await act(initial, buyer, { expectedVersion: 1 }, 'withdraw')).body.status).toBe('WITHDRAWN');
    expect((await act(initial, owner, decision)).status).toBe(409);
    const race = await Promise.all([submit(buyer, 'leave-one'), submit(buyer, 'leave-two')]);
    expect(race.map(r => r.status).sort()).toEqual([201, 409]);
    const row = AgencyLeaveRequestSchema.parse(race.find(r => r.status === 201)!.body);
    const id = row.requestId;
    expect(row.ownerDeadlineAt - row.submittedAt).toBe(AGENCY_LEAVE_OWNER_TIMEOUT_MS);
    expect((await entry(owner)).owner!.pending.leaveRequests).toBe(1);
    expect((await get(leave(), buyer)).status).toBe(403);
    expect((await get(queueUrl, content)).status).toBe(403);
    expect((await act(id, buyer, decision)).status).toBe(403);
    expect((await act(id, content, final)).status).toBe(403);
    expect((await act(id, second, decision, 'withdraw')).status).toBe(404);
    expect((await act(id, buyer, decision, 'appeal')).status).toBe(409);
    expect((await act(id, admin, { ...final, expectedVersion: 1 })).status).toBe(409);
    expect((await act(id, owner, { ...reject, reason: '' })).status).toBe(422);
    expect((await act(id, owner, reject)).body.status).toBe('OWNER_REJECTED');
    expect((await act(id, admin, final)).status).toBe(409);
    expect((await entry(buyer)).leaveRequest!.allowedActions).toContain('APPEAL');
    expect((await act(id, buyer, { expectedVersion: 2 }, 'withdraw')).body.status).toBe('WITHDRAWN');
    expect((await act(id, owner, decision)).status).toBe(409);
    expect((await entry(buyer)).allowedActions).toContain('REQUEST_LEAVE');
  });

  it('keeps the original rejection and appeal through restart and rejects forged escalation', async () => {
    const id = (await submit()).body.requestId;
    await act(id, owner, reject);
    const appeal = await act(id, buyer, { expectedVersion: 2, note: 'Please review' }, 'appeal');
    expect(appeal.body).toMatchObject({ version: 3, escalation: 'APPEAL', note: 'My exit', ownerDecision: { reason: reject.reason } });
    await restart(() => {});
    const row = (await get(queueUrl, admin)).body.items[0];
    expect(row.appealNote).toBe('Please review');
    expect((await act(id, admin, { ...final, expectedVersion: 3 })).status).toBe(409);
    for (const action of ['APPROVE', 'REJECT']) {
      expect((await act(id, admin, { action, expectedVersion: 3, escalation: 'APPEAL' })).status).toBe(422);
    }
    expect((await act(id, admin, { ...reject, expectedVersion: 3, escalation: 'APPEAL' })).body.status).toBe('PLATFORM_REJECTED');
    expect(await entry(buyer)).toMatchObject({ role: 'MEMBER', cooldownUntil: null });
  }, 30000);

  it('escalates unanswered requests on restart without ending membership, and allows withdrawal', async () => {
    const id = (await submit()).body.requestId;
    const start = Date.now() - AGENCY_LEAVE_OWNER_TIMEOUT_MS - 100;
    await restart(s => {
      const m = s.agencyMemberships!.find(m => m.userId === 'local_buyer_1')!;
      m.leaveRequests![0].submittedAt = start;
    });
    const current = await entry(buyer);
    expect(current.role).toBe('MEMBER');
    expect(current.leaveRequest).toMatchObject({ escalation: 'OWNER_TIMEOUT', version: 2, escalatedAt: start + AGENCY_LEAVE_OWNER_TIMEOUT_MS });
    expect((await entry(owner)).owner!.pending.leaveRequests).toBe(0);
    expect((await act(id, owner, decision)).status).toBe(409);
    expect((await act(id, admin, { ...final, escalation: 'OWNER_TIMEOUT' })).status).toBe(422);
    expect((await act(id, buyer, { expectedVersion: 2 }, 'withdraw')).status).toBe(200);
    expect((await act(id, admin, { ...final, escalation: 'OWNER_TIMEOUT', reason: 'Verified' })).status).toBe(409);
  }, 30000);

  it('invalidates old review links after removal and rejoin without cooldown', async () => {
    const old = (await entry(buyer)).membership!.membershipId;
    const id = (await submit()).body.requestId;
    expect((await act(id, owner, decision, 'decision', 'past-owner')).body.status).toBe('WAITING_PLATFORM');
    expect((await call('DELETE', root + '/' + agencyId + '/members/' + old, owner)).status).toBe(200);
    expect((await entry(buyer)).cooldownUntil).toBeNull();
    expect(await enroll()).not.toBe(old);
    expect((await act(id, owner, decision, 'decision', 'past-owner')).status).toBe(409);
    expect((await act(id, admin, final)).body.error.code).toBe('AGENCY_MEMBER_GONE');
    expect((await entry(buyer)).leaveRequest).toBeNull();
  });

  it('revokes reviewed screenshot access at formal exit and keeps it revoked on rejoining', async () => {
    const submitted = await call('POST', '/api/player/applications', buyer, {
      type: 'FIRST_PLAYER', gameId: 'ludo', rulesAccepted: true, rulesVersion: 'v1', policyVersion: 'pol_v1',
      gameDetails: { introduction: 'A detailed introduction', screenshotKeys: [await upload(buyer, 'player_game_screenshot')] },
      presentation: { coverIntro: 'Welcome', coverImageKey: await upload(buyer, 'player_cover') },
      services: [{ name: 'Duo', description: 'Friendly games', unit: 'hour', unitPrice: 10 }],
    });
    expect(submitted.status).toBe(201);
    const path = '/api/player/applications/' + submitted.body.applicationId;
    const evidence = (await get(path, owner)).body.gameDetails.evidenceAttachments[0].accessPath;
    expect((await call('POST', path + '/decision', content, decision)).status).toBe(200);
    const check = async (token: string | undefined, status: number) => {
      expect(await get(evidence, token)).toMatchObject({ status, cache: 'private, no-store' });
    };
    await check(owner, 200);
    for (const token of [undefined, 'invalid', second]) await check(token, 404);
    const old = (await entry(buyer)).membership!.membershipId;
    const setDays = async (leaveCooldownDays: number) => {
      expect((await call('PATCH', config, admin, { leaveCooldownDays, reason: 'Test immediate rejoin' })).status).toBe(200);
    };
    await setDays(0);
    const id = (await submit()).body.requestId;
    expect((await act(id, owner, decision)).status).toBe(200);
    await check(owner, 200);
    expect((await act(id, admin, final)).status).toBe(200);
    await check(owner, 404);
    expect(await enroll()).not.toBe(old);
    await check(owner, 404);
    await check(buyer, 200);
    await check(content, 200);
    await setDays(7);
  });

  it('serializes withdrawal and approval, then applies seven days only at formal exit', async () => {
    const request = await submit(buyer, 'stable-request');
    expect((await submit(buyer, 'stable-request')).body).toEqual(request.body);
    let id = request.body.requestId;
    expect((await act(id, owner, decision)).body.escalation).toBe('OWNER_APPROVED');
    expect(await entry(buyer)).toMatchObject({ role: 'MEMBER', cooldownUntil: null, leaveCooldownDays: 7 });
    const race = await Promise.all([act(id, admin, final, 'decision', 'stable-final'), act(id, buyer, { expectedVersion: 2 }, 'withdraw')]);
    expect(race.map(r => r.status).sort()).toEqual([200, 409]);
    if (race[1].status === 200) {
      id = (await submit()).body.requestId;
      await act(id, owner, decision);
      expect((await act(id, admin, final, 'decision', 'stable-final')).status).toBe(200);
    }
    const result = await act(id, admin, final, 'decision', 'stable-final');
    expect(result.body.status).toBe('APPROVED');
    expect((await act(id, admin, final)).status).toBe(409);
    const after = await entry(buyer);
    expect(after.role).toBe('NONE');
    expect(after.cooldownUntil).toBe(result.body.leftAt + 7 * 86400000);
    expect(after.leaveRequest!.membershipId).toBe(request.body.membershipId);
    expect((await call('POST', join(), buyer)).body.error.code).toBe('AGENCY_COOLDOWN_ACTIVE');
    expect((await call('POST', create, buyer, { name: 'Blocked', intro: '' })).status).toBe(409);
  });

  it('persists admin settings, protects previous cooldowns and permits immediate rejoin at zero', async () => {
    const previous = (await entry(buyer)).cooldownUntil;
    const patch = { leaveCooldownDays: 0, reason: 'New rule' };
    expect((await call('PATCH', config, content, patch)).status).toBe(403);
    for (const days of [-1, 91, 1.5]) expect((await call('PATCH', config, admin, { ...patch, leaveCooldownDays: days })).status).toBe(422);
    expect((await call('PATCH', config, admin, patch, 'config-key')).status).toBe(200);
    expect((await call('PATCH', config, admin, { ...patch, leaveCooldownDays: 5 }, 'config-key')).status).toBe(409);
    await restart(() => {});
    expect(AgencyAdminConfigSchema.parse((await get(config, admin)).body).leaveCooldownDays).toBe(0);
    expect((await entry(buyer)).cooldownUntil).toBe(previous);
    const old = await enroll(second);
    const id = (await submit(second)).body.requestId;
    await act(id, owner, reject);
    await act(id, second, { expectedVersion: 2 }, 'appeal');
    const result = await act(id, admin, { ...decision, expectedVersion: 3, escalation: 'APPEAL', reason: 'Verified' });
    expect(result.body.status).toBe('APPROVED');
    expect((await entry(second)).cooldownUntil).toBeNull();
    expect(await enroll(second)).not.toBe(old);
  }, 30000);

  it('blocks both the first reviewer and the new owner on the platform after a transfer', async () => {
    const prior = (await entry(buyer)).leaveRequest!.requestId;
    await enroll(admin);
    const id = (await submit(second)).body.requestId;
    expect((await act(id, owner, decision)).status).toBe(200);
    const url = queueUrl + '/' + id + '/decision';
    const actions = async (token: string) => {
      const response = await get(queueUrl + '?status=WAITING_PLATFORM', token);
      expect(response.status).toBe(200);
      return response.body.items.find((r: { requestId: string }) => r.requestId === id).allowedActions;
    };
    expect((await get(config, content)).status).toBe(403);
    expect((await call('POST', url, content, final)).status).toBe(403);
    expect(await actions(admin)).toEqual(['APPROVE', 'REJECT']);
    await restart(s => {
      s.agencies!.find(a => a.id === agencyId)!.ownerId = 'local_admin';
      for (const userId of ['local_player_pubg', 'local_player_fc', 'local_buyer_1']) {
        const user = s.users.find(u => u.id === userId)!;
        user.role = 'ADMIN';
        user.adminRoleTemplate = 'SUPER_ADMIN';
      }
    });
    expect((await act(prior, admin, final, 'decision', 'stable-final')).status).toBe(403);
    for (const token of [owner, admin, second]) {
      expect(await actions(token)).toEqual([]);
      for (const action of ['APPROVE', 'REJECT']) {
        const result = await call('POST', url, token, { ...final, action, reason: 'Review', ownerReviewerId: 'forged' });
        expect(result.status).toBe(403);
        if (token === second) expect(result.body.error.code).toBe('AGENCY_SELF_REVIEW_FORBIDDEN');
      }
    }
    expect((await entry(second)).leaveRequest).toMatchObject({ status: 'WAITING_PLATFORM', version: 2 });
    expect(await actions(buyer)).toEqual(['APPROVE', 'REJECT']);
    expect((await call('POST', url, buyer, final)).body.status).toBe('APPROVED');
  }, 30000);
});
