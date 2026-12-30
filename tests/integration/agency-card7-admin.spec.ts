import { validateSnapshot } from '../../scripts/pg-import.js';
import type { SystemFeedItem } from '../../shared/tickets.js';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AgencyEntrySchema, AdminAgencySummarySchema, AdminAgencyJoinRequestSchema, AdminAgencyLeaveRequestSchema, AdminAgencyProfileChangeSchema, AdminAgencyCreateApplicationSchema,
} from '../../shared/agency.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';
import type { PersistedState } from '../../backend/domain/types.js';

describe.sequential('Card 7 • administration and private system notifications', () => {
  let app: IsolatedApp;
  let admin: string, owner: string, buyer: string, second: string, content: string, other: string, third: string;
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

  const adminRoot = '/api/admin/agencies';
  const join = () => root + '/' + agencyId + '/join-requests';
  const review = (id: string, platform = false) => (platform ? adminRoot : root) + '/join-requests/' + id + '/decision';
  beforeAll(async () => {
    // Existing self-service installations retain their application workflow during migration.
    app = await isolatedApp({ env: { AGENCY_CREATION_POLICY: 'self-service' }, seeded: true });
    [admin, owner, buyer, second, content, other, third] = await Promise.all(
      ['admin', 'pubg', 'buyer1', 'fc', 'content-admin', 'buyer2', 'freefire'].map(async name =>
        (await call('POST', '/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token));
    const first = await call('POST', create, owner, { name: 'Original', intro: '' });
    expect((await call('POST', queue + '/' + first.body.applicationId + '/decision', admin, decision)).status).toBe(200);
    agencyId = (await entry(owner)).agency!.id;
  }, 90000);
  afterAll(async () => { await app?.stop(); });

  const leave = () => root + '/' + agencyId + '/leave-requests';
  const queueUrl = adminRoot + '/leave-requests';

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

  const feed = '/api/notifications/system';
  const notices = async (token: string, kind: string) =>
    ((await get(feed, token)).body as SystemFeedItem[]).filter(n => n.kind === kind);
  const leadership = () => adminRoot + '/' + agencyId;
  const transfer = () => leadership() + '/transfer-owner';
  const dissolve = () => leadership() + '/dissolve';
  const edit = () => root + '/' + agencyId + '/profile-changes';
  const invite = (token: string) => call('POST', root + '/' + agencyId + '/invitations', token, { userId: 'local_player_ff' });
  const profile = async (token: string) => {
    const response = await call('POST', edit(), token, { name: 'Updated', intro: '', coverKey: await upload(token, 'agency_cover') });
    expect(response.status).toBe(201);
    return response.body.profile.coverUrl;
  };
  const apply = async (buyer: string) => {
    const submitted = await call('POST', '/api/player/applications', buyer, {
      type: buyer === second ? 'ADD_GAME' : 'FIRST_PLAYER', gameId: 'ludo', rulesAccepted: true, rulesVersion: 'v1', policyVersion: 'pol_v1',
      gameDetails: { introduction: 'A detailed introduction', screenshotKeys: [await upload(buyer, 'player_game_screenshot')] },
      presentation: { coverIntro: 'Welcome', coverImageKey: await upload(buyer, 'player_cover') },
      services: [{ name: 'Duo', description: 'Friendly games', unit: 'hour', unitPrice: 10 }],
    });
    expect(submitted.status).toBe(201);
    const path = '/api/player/applications/' + submitted.body.applicationId;
    return path;
  };
  let evidence: string, pending: string, firstLeave: string, waiting: string, pendingCover: string;
  it('guards the admin APIs, rejects stale terms, self-transfer and unresolved leave', async () => {
    await enroll();
    const targetMembershipId = await enroll(second);
    await enroll(admin);
    const input = { targetMembershipId, targetUserId: 'local_player_fc', expectedVersion: 1, reason: 'New leadership' };
    for (const url of [adminRoot, leadership() + '/members', adminRoot + '/invitations']) {
      expect((await get(url, content)).status).toBe(403);
      expect((await get(url, owner)).status).toBe(403);
    }
    expect(AdminAgencySummarySchema.parse((await get(adminRoot + '?q=Original', admin)).body.items[0]).version).toBe(1);
    expect((await get(leadership() + '/members', admin)).body.items).toContainEqual(expect.objectContaining({ membershipId: targetMembershipId }));
    expect((await call('POST', transfer(), content, input)).status).toBe(403);
    expect((await call('POST', dissolve(), content, input)).status).toBe(403);
    expect((await call('POST', transfer(), admin, { ...input, reason: '' })).status).toBe(422);
    expect((await call('POST', transfer(), admin, { ...input, targetMembershipId: 'old' })).status).toBe(409);
    expect((await call('POST', transfer(), admin, { ...input, targetUserId: 'local_admin' })).status).toBe(403);
    const id = (await submit(second)).body.requestId;
    expect((await call('POST', transfer(), admin, input)).status).toBe(409);
    expect((await act(id, second, { expectedVersion: 1 }, 'withdraw')).status).toBe(200);
    expect((await notices(owner, 'AGENCY_CREATE_APPROVED'))).toHaveLength(1);
    expect(AdminAgencyCreateApplicationSchema.parse((await get(queue, admin)).body.items[0]).applicant.region).toBeTruthy();
  });

  it('hands over active tasks and evidence without extending deadlines or exposing private data', async () => {
    const term = (await entry(owner)).membership!.membershipId;
    const reviewed = await apply(buyer);
    evidence = (await get(reviewed, owner)).body.gameDetails.evidenceAttachments[0].accessPath;
    expect((await call('POST', reviewed + '/decision', content, decision)).status).toBe(200);
    expect(await notices(buyer, 'PLAYER_APPLICATION_APPROVED')).toHaveLength(1);
    pending = await apply(admin);
    const todo = (await notices(owner, 'PLAYER_APPLICATION_SUBMITTED'))[0];
    expect(JSON.stringify(todo)).not.toMatch(/screenshot|cover|introduction|accessPath|note/i);
    expect(todo.playerApplication?.applicationId).toBe(pending.split('/').at(-1));
    const own = await apply(second);
    const cover = await profile(owner);
    expect((await get(cover, admin)).status).toBe(200);
    const declined = await invite(owner);
    expect((await call('POST', root + '/invitations/' + declined.body.invitationId + '/respond', third,
      { action: 'DECLINE', expectedVersion: 1 })).status).toBe(200);
    expect(await notices(owner, 'AGENCY_INVITATION_DECLINED')).toHaveLength(1);
    expect((await invite(owner)).status).toBe(201);
    expect(await notices(third, 'AGENCY_INVITATION_RECEIVED')).toHaveLength(1);
    expect((await call('POST', join(), other)).status).toBe(201);
    firstLeave = (await submit()).body.requestId;
    expect((await act(firstLeave, owner, decision)).status).toBe(200);
    const next = (await submit(admin)).body;
    waiting = next.requestId;
    const targetMembershipId = (await entry(second)).membership!.membershipId;
    const input = { targetMembershipId, targetUserId: 'local_player_fc', expectedVersion: 1, reason: 'New leadership' };
    const retry = () => call('POST', transfer(), admin, input, 'transfer-once');
    const results = await Promise.all([retry(), retry()]);
    expect(results[0].body).toEqual(results[1].body);
    expect(AdminAgencySummarySchema.parse(results[0].body)).toMatchObject({ version: 2, owner: { userId: 'local_player_fc' } });
    expect((await call('POST', transfer(), admin, input)).status).toBe(409);
    expect((await entry(owner)).membership!.membershipId).toBe(term);
    expect((await entry(admin)).leaveRequest!.ownerDeadlineAt).toBe(next.ownerDeadlineAt);
    expect((await get(join(), owner)).status).toBe(403);
    expect((await act(waiting, owner, decision)).status).toBe(403);
    expect((await get(leave(), second)).body.items).toContainEqual(expect.objectContaining({ requestId: waiting }));
    for (const token of [owner, second, admin]) expect((await get(cover, token)).status).toBe(404);
    expect((await get(evidence, owner)).status).toBe(404);
    expect(await get(evidence, second)).toMatchObject({ status: 200, cache: 'private, no-store' });
    expect((await get(pending, second)).status).toBe(200);
    expect((await call('POST', own + '/decision', second, decision)).status).toBe(403);
    expect((await get(own, content)).body.membershipId).toBeNull();
    expect((await get('/api/account/deletion', second)).body.blocker).toBe('DELETION_AGENCY_OWNER');
    expect((await get('/api/account/deletion', owner)).body.blocker).not.toBe('DELETION_AGENCY_OWNER');
    expect((await get(pending, owner)).status).not.toBe(200);
    expect(await notices(third, 'AGENCY_INVITATION_RECEIVED')).toHaveLength(0);
    expect((await get(adminRoot + '/invitations', admin)).body.items[0].status).toBe('REVOKED');
    for (const kind of ['PLAYER_APPLICATION_SUBMITTED', 'AGENCY_JOIN_REQUEST_RECEIVED', 'AGENCY_LEAVE_REQUEST_RECEIVED']) {
      expect(await notices(owner, kind)).toHaveLength(0);
      expect(await notices(second, kind)).toHaveLength(1);
    }
    expect((await call('PUT', feed + '/read', owner, { id: todo.id })).status).toBe(404);
    expect(await notices(second, 'AGENCY_OWNER_TRANSFERRED')).toHaveLength(1);
    const joinRow = AdminAgencyJoinRequestSchema.parse((await get(adminRoot + '/join-requests?status=PENDING_REVIEW', admin)).body.items[0]);
    expect(joinRow).toMatchObject({ agencyId, agencyName: 'Original', ownerUserId: 'local_player_fc', applicant: { userId: 'local_buyer_2' } });
    const change = AdminAgencyProfileChangeSchema.parse((await get(adminRoot + '/profile-changes', admin)).body.items[0]);
    expect(change.decision?.reason).toBe('AGENCY_OWNER_TRANSFERRED');
    const row = AdminAgencyLeaveRequestSchema.parse((await get(queueUrl, admin)).body.items[0]);
    expect(row).toMatchObject({ requestId: firstLeave, escalation: 'OWNER_APPROVED', ownerUserId: 'local_player_fc' });
    pendingCover = await profile(second);
  }, 30000);

  it('keeps the original first reviewer and current owner recused, sends a ruling to both parties', async () => {
    await restart(s => {
      for (const id of ['local_player_pubg', 'local_player_fc']) {
        const u = s.users.find(u => u.id === id)!;
        u.role = 'ADMIN';
        u.adminRoleTemplate = 'SUPER_ADMIN';
      }
    });
    const url = queueUrl + '/' + firstLeave + '/decision';
    for (const token of [owner, second]) expect((await call('POST', url, token, final)).status).toBe(403);
    expect((await call('POST', dissolve(), second, { expectedVersion: 2, reason: 'Self' })).status).toBe(403);
    expect((await call('POST', url, admin, { ...final, action: 'REJECT', reason: 'Stay' })).status).toBe(200);
    for (const token of [buyer, second]) expect(await notices(token, 'AGENCY_LEAVE_PLATFORM_REJECTED')).toHaveLength(1);
    expect(await notices(owner, 'AGENCY_LEAVE_PLATFORM_REJECTED')).toHaveLength(0);
    expect((await act(waiting, second, decision)).status).toBe(200);
  }, 30000);

  it('closes pending relationships on dissolution, with no cooldown or loss of platform review', async () => {
    expect((await invite(second)).status).toBe(201);
    expect((await get(pendingCover, second)).status).toBe(200);
    const input = { expectedVersion: 2, reason: 'Dissolve by operations' };
    expect((await call('POST', dissolve(), admin, { ...input, reason: '' })).status).toBe(422);
    const result = await call('POST', dissolve(), admin, input);
    expect(result.body).toMatchObject({ status: 'DISSOLVED', memberCount: 0, version: 3 });
    for (const token of [owner, buyer, second, admin]) {
      expect((await entry(token)).membership).toBeNull();
      expect(await notices(token, 'AGENCY_DISSOLVED')).toHaveLength(1);
      expect((await get(pendingCover, token)).status).toBe(404);
    }
    expect((await get(evidence, second)).status).toBe(404);
    expect((await get('/api/account/deletion', second)).body.blocker).not.toBe('DELETION_AGENCY_OWNER');
    expect((await get(pending, content)).status).toBe(200);
    expect(await notices(second, 'AGENCY_JOIN_REQUEST_RECEIVED')).toHaveLength(0);
    expect(await notices(other, 'AGENCY_JOIN_REJECTED')).toHaveLength(1);
    await restart(s => {
      expect(() => validateSnapshot(s)).not.toThrow();
      const audit = s.auditLogs.filter(r => r.action === 'AGENCY_OWNER_TRANSFERRED');
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ actorUserId: 'local_admin', timestamp: expect.any(Number), targetId: agencyId,
        metadata: { previousOwnerId: 'local_player_pubg', nextOwnerId: 'local_player_fc', reason: 'New leadership' } });
      expect(s.auditLogs.find(r => r.action === 'AGENCY_DISSOLVED')?.metadata).toMatchObject({
        previousOwnerId: 'local_player_fc', nextOwnerId: null, reason: input.reason,
      });
      expect(s.agencies![0].pendingCover).toBeUndefined();
      expect(s.agencies![0].profileChanges![0].decision?.reason).toBe('AGENCY_DISSOLVED');
      expect(s.agencyMemberships!.every(m => m.leaveMethod === 'AGENCY_DISSOLVED' && !m.cooldownUntil)).toBe(true);
      expect(s.agencyInvitations!.some(i => i.status === 'INVALID' && i.closureReason === 'AGENCY_DISSOLVED')).toBe(true);
      expect(s.agencyMemberships!.find(m => m.userId === 'local_admin')!.leaveRequests![0].closureReason).toBe('AGENCY_DISSOLVED');
      expect(s.playerApplications!.find(r => r.userId === 'local_admin')!.agencyId).toBeUndefined();
    });
    expect((await call('POST', pending + '/decision', content, decision)).status).toBe(200);
    const next = await call('POST', create, second, { name: 'Fresh start', intro: '' });
    expect(next.status).toBe(201);
    expect((await call('POST', queue + '/' + next.body.applicationId + '/decision', admin, decision)).status).toBe(200);
    agencyId = (await entry(second)).agency!.id;
    const invitation = await invite(second);
    expect((await call('POST', root + '/invitations/' + invitation.body.invitationId + '/respond', third,
      { action: 'ACCEPT', expectedVersion: 1 })).status).toBe(200);
    expect(await notices(second, 'AGENCY_INVITATION_ACCEPTED')).toHaveLength(1);
    const term = (await entry(third)).membership!.membershipId;
    expect((await call('DELETE', root + '/' + agencyId + '/members/' + term, second)).status).toBe(200);
    expect(await notices(third, 'AGENCY_MEMBER_REMOVED')).toHaveLength(1);
  }, 30000);
});
