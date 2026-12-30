import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AdminAgencyCreateApplicationSchema, AgencyCreateApplicationSchema, AgencyEntrySchema,
  AgencyInvitationSchema, AgencyJoinRequestSchema, AgencyMemberSchema, AgencyMembershipSchema,
  AgencySearchResultSchema, AGENCY_INVITATION_TTL_MS, AGENCY_JOIN_REQUEST_TTL_MS,
} from '../../shared/agency.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';
import type { PersistedState } from '../../backend/domain/types.js';

describe.sequential('Card 4 • agency applications, membership and private access', () => {
  let app: IsolatedApp;
  let admin: string, owner: string, buyer: string, second: string, content: string, outside: string;
  let firstId: string, secondId: string;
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
  const fixture = (fn: (s: PersistedState) => void) => app.restart({}, () => {
    const file = path.join(app.root, 'backend/data/storage.json');
    const s = JSON.parse(readFileSync(file, 'utf8'));
    fn(s);
    writeFileSync(file, JSON.stringify(s));
  });
  const decide = (id: string, expectedVersion = 1, action = 'APPROVE', token = admin) =>
    call('POST', queue + '/' + id + '/decision', token, { action, expectedVersion, reason: 'Please revise' });
  const invite = (agencyId = firstId, token = owner, userId = 'local_buyer_1') =>
    call('POST', root + '/' + agencyId + '/invitations', token, { userId });
  const accept = (invitationId: string, token = buyer, key?: string) =>
    call('POST', root + '/invitations/' + invitationId + '/respond', token, { action: 'ACCEPT', expectedVersion: 1 }, key);
  const remove = (membershipId: string, token = owner) =>
    call('DELETE', root + '/' + firstId + '/members/' + membershipId, token);

  beforeAll(async () => {
    // Existing self-service installations retain their application workflow during migration.
    app = await isolatedApp({ env: { AGENCY_CREATION_POLICY: 'self-service' }, seeded: true });
    // Simulate the pre-Card-4 snapshot without touching shared or production state.
    await fixture(s => {
      delete s.agencies; delete s.agencyApplications; delete s.agencyMemberships;
      delete s.agencyInvitations; delete s.agencyWrites;
      s.users.find(u => u.id === 'local_player_ff')!.region = 'tr';
    });
    [admin, owner, buyer, second, content, outside] = await Promise.all(
      ['admin', 'pubg', 'buyer1', 'fc', 'content-admin', 'freefire'].map(async name =>
        (await call('POST', '/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token));
  }, 90000);
  afterAll(async () => { await app?.stop(); });

  it('authenticates creation review, protects cover provenance and allocates an ID once', async () => {
    expect((await entry(owner)).role).toBe('NONE');
    const profile = { name: 'Team Alpha', intro: 'Welcome', coverKey: await upload(owner, 'agency_cover') };
    expect((await call('POST', create, buyer, profile)).status).toBe(422);
    expect((await call('POST', create, owner, { ...profile, coverKey: await upload(owner, 'player_cover') })).status).toBe(422);
    const first = await call('POST', create, owner, profile, 'create-one');
    expect(first.status).toBe(201);
    const row = AgencyCreateApplicationSchema.parse(first.body);
    expect(first.body).not.toHaveProperty('applicant');
    expect((await call('POST', create, owner, profile, 'create-one')).body).toEqual(first.body);
    expect((await call('POST', create, owner, { ...profile, name: 'Other' }, 'create-one')).status).toBe(409);
    expect((await get(queue, content)).status).toBe(403);
    expect((await decide(row.applicationId, 1, 'APPROVE', content)).status).toBe(403);
    expect(AdminAgencyCreateApplicationSchema.parse((await get(queue, admin)).body.items[0]).applicant.userId).toBe('local_player_pubg');
    const cover = row.profile.coverUrl!;
    expect((await get(cover, owner)).cache).toContain('no-store');
    expect((await get(cover, admin)).status).toBe(200);
    for (const viewer of [undefined, buyer, content]) expect((await get(cover, viewer)).status).toBe(404);
    expect((await decide(row.applicationId, 99)).status).toBe(409);
    expect((await decide(row.applicationId, 1, 'REJECT')).body.status).toBe('REJECTED');
    expect((await get(cover, owner)).status).toBe(200);
    expect((await get(cover, admin)).status).toBe(404);
    const revised = await call('PUT', create + '/' + row.applicationId, owner, { name: profile.name, intro: 'Updated', expectedVersion: 2 });
    expect(revised.body).toMatchObject({ version: 3, profile: { coverUrl: cover } });
    const race = await Promise.all([decide(row.applicationId, 3), decide(row.applicationId, 3)]);
    expect(race.map(r => r.status).sort()).toEqual([200, 409]);
    const current = await entry(owner);
    firstId = current.agency!.id;
    expect(current).toMatchObject({ role: 'OWNER', agency: { publicId: expect.stringMatching(/^\d{6}$/), memberCount: 1 } });
    expect((await get(cover)).status).toBe(200);
    expect((await get('/api/account/deletion', owner)).body.blocker).toBe('DELETION_AGENCY_OWNER');
    for (const path of ['/api/account/deletion/code', '/api/account/deletion']) {
      expect((await call('POST', path, owner, {})).body.error.code).toBe('DELETION_AGENCY_OWNER');
    }
    const other = await call('POST', create, second, { name: 'Team Beta', intro: '' });
    expect((await decide(other.body.applicationId)).status).toBe(200);
    secondId = (await entry(second)).agency!.id;
    expect((await entry(second)).agency!.publicId).not.toEqual(current.agency!.publicId);
    const self = await call('POST', create, admin, { name: 'Self', intro: '' });
    expect((await decide(self.body.applicationId)).body.error.code).toBe('AGENCY_SELF_REVIEW_FORBIDDEN');
  }, 30000);

  it('keeps the live cover public while protecting a pending profile cover by current owner term', async () => {
    const current = await entry(owner);
    const key = await upload(owner, 'agency_cover');
    const url = root + '/covers/' + encodeURIComponent(key);
    expect((await get(url, owner)).status).toBe(404);
    const setBinding = (membershipId: string) => fixture(s => {
      const agency = s.agencies!.find(a => a.id === firstId)!;
      agency.pendingCover = { key, submittedBy: agency.ownerId, membershipId };
    });
    await setBinding(current.membership!.membershipId);
    expect((await get(current.agency!.coverUrl!)).status).toBe(200);
    for (const viewer of [owner, admin]) {
      const response = await get(url, viewer);
      expect(response.status).toBe(200);
      expect(response.cache).toContain('no-store');
    }
    for (const viewer of [undefined, buyer, second, content]) expect((await get(url, viewer)).status).toBe(404);
    await setBinding('previous-owner-term');
    expect((await get(url, owner)).status).toBe(404);
    expect((await get(url, admin)).status).toBe(404);
  }, 30000);

  it('keeps the invitee inbox separate from the owner list for decline and acceptance', async () => {
    const inbox = root + '/me/invitations';
    const sent = root + '/' + firstId + '/invitations';
    const first = AgencyInvitationSchema.parse((await invite()).body);
    const received = await get(inbox, buyer);
    expect(received).toMatchObject({ status: 200, body: { items: [{
      invitationId: first.invitationId, status: 'PENDING', allowedActions: ['ACCEPT', 'DECLINE'],
    }], nextCursor: null } });
    expect(await get(inbox, second)).toMatchObject({ status: 200, body: { items: [] } });
    expect((await get(sent, buyer)).status).toBe(403);
    expect((await get(sent, second)).status).toBe(403);
    expect(await get(sent, owner)).toMatchObject({ status: 200, body: { items: [{
      invitationId: first.invitationId, allowedActions: ['REVOKE'],
    }] } });

    const respond = root + '/invitations/' + received.body.items[0].invitationId + '/respond';
    const decline = { action: 'DECLINE', expectedVersion: first.version };
    expect((await call('POST', respond, second, decline)).status).toBe(404);
    expect((await call('POST', respond, buyer, decline)).body.status).toBe('DECLINED');
    expect((await get(inbox, buyer)).body.items[0].status).toBe('DECLINED');
    expect((await entry(buyer)).membership).toBeNull();

    const next = AgencyInvitationSchema.parse((await invite()).body);
    const pending = (await get(inbox, buyer)).body.items.find((row: { status: string }) => row.status === 'PENDING');
    expect(pending.invitationId).toBe(next.invitationId);
    expect((await accept(pending.invitationId, second)).status).toBe(404);
    expect((await accept(pending.invitationId)).body.status).toBe('ACCEPTED');
    const current = await entry(buyer);
    expect(current.agency!.id).toBe(firstId);
    expect((await remove(current.membership!.membershipId)).status).toBe(200);
  });

  it('limits search and requests to region, protects withdrawal and creation locks', async () => {
    const search = async (q: string, token = buyer) => (await get(root + '/search?q=' + q, token)).body.items;
    const found = AgencySearchResultSchema.parse((await search('alPh'))[0]);
    expect(found.id).toBe(firstId);
    for (const q of [found.publicId, found.owner.userId]) expect((await search(q))[0].id).toBe(firstId);
    expect(await search(found.publicId.slice(0, 5))).toHaveLength(0);
    expect(await search('Team', outside)).toHaveLength(0);
    const route = root + '/' + firstId + '/join-requests';
    expect((await call('POST', route, outside)).body.error.code).toBe('AGENCY_REGION_MISMATCH');
    expect((await invite(firstId, owner, 'local_player_ff')).status).toBe(404);
    const pending = await invite();
    const lock = await call('POST', create, buyer, { name: 'Pending', intro: '' });
    expect((await accept(pending.body.invitationId)).body.error.code).toBe('AGENCY_CREATION_PENDING');
    expect((await call('POST', route, buyer)).status).toBe(409);
    expect((await call('POST', create + '/' + lock.body.applicationId + '/withdraw', buyer, { expectedVersion: 1 })).status).toBe(200);
    const answers = await Promise.all([call('POST', route, buyer), call('POST', route, buyer)]);
    expect(answers.map(r => r.status).sort()).toEqual([201, 409]);
    const row = AgencyJoinRequestSchema.parse(answers.find(r => r.status === 201)!.body);
    expect(row.expiresAt! - row.submittedAt).toBe(AGENCY_JOIN_REQUEST_TTL_MS);
    const path = root + '/join-requests/' + row.applicationId + '/withdraw';
    expect((await call('POST', path, owner, { expectedVersion: 1 })).status).toBe(404);
    expect((await call('POST', path, buyer, { expectedVersion: 2 })).status).toBe(409);
    expect((await call('POST', path, buyer, { expectedVersion: 1 })).body.status).toBe('WITHDRAWN');
    const revoke = root + '/invitations/' + pending.body.invitationId + '/revoke';
    expect((await call('POST', revoke, second, { expectedVersion: 1 })).status).toBe(403);
    expect((await call('POST', revoke, owner, { expectedVersion: 1 })).status).toBe(200);
    expect((await accept(pending.body.invitationId)).status).toBe(409);
  });

  it('rechecks invitation expiry, region and cooldown at acceptance', async () => {
    const invitation = AgencyInvitationSchema.parse((await invite()).body);
    expect(invitation.expiresAt - invitation.sentAt).toBe(AGENCY_INVITATION_TTL_MS);
    expect((await accept(invitation.invitationId, second)).status).toBe(404);
    await fixture(s => {
      s.users.find(u => u.id === 'local_buyer_1')!.region = 'tr';
      s.agencyInvitations!.find(i => i.id === invitation.invitationId)!.expiresAt = Date.now();
    });
    expect((await accept(invitation.invitationId)).body.error.code).toBe('AGENCY_INVITATION_UNAVAILABLE');
    await fixture(s => {
      s.agencyInvitations!.find(i => i.id === invitation.invitationId)!.expiresAt = Date.now() + 86400000;
    });
    expect((await accept(invitation.invitationId)).body.error.code).toBe('AGENCY_REGION_MISMATCH');
    await fixture(s => {
      s.users.find(u => u.id === 'local_buyer_1')!.region = 'ar';
      s.agencyMemberships!.push({ id: 'old', agencyId: firstId, userId: 'local_buyer_1', joinedAt: 1,
        leftAt: 2, leaveMethod: 'VOLUNTARY_APPROVED', cooldownUntil: Date.now() + 86400000 });
    });
    expect((await accept(invitation.invitationId)).body.error.code).toBe('AGENCY_COOLDOWN_ACTIVE');
    await fixture(s => { s.agencyMemberships!.find(m => m.id === 'old')!.cooldownUntil = 3; });
    const decline = root + '/invitations/' + invitation.invitationId + '/respond';
    expect((await call('POST', decline, buyer, { action: 'DECLINE', expectedVersion: 1 })).body.status).toBe('DECLINED');
    expect((await accept(invitation.invitationId)).status).toBe(409);
  }, 90000);

  it('serializes two agencies accepting one user and closes outstanding intents', async () => {
    const a = (await invite()).body;
    const b = (await invite(secondId, second)).body;
    expect((await invite()).status).toBe(409);
    expect((await call('POST', root + '/' + firstId + '/join-requests', buyer)).status).toBe(201);
    const race = await Promise.all([accept(a.invitationId, buyer, 'accept-a'), accept(b.invitationId, buyer, 'accept-b')]);
    expect(race.map(r => r.status).sort()).toEqual([200, 409]);
    const current = await entry(buyer);
    expect(current.role).toBe('MEMBER');
    expect(current.latestApplication!.status).toBe('WITHDRAWN');
    expect(current.pendingInvitations.count).toBe(0);
    const firstWins = current.agency!.id === firstId;
    expect((await accept(firstWins ? a.invitationId : b.invitationId, buyer, firstWins ? 'accept-a' : 'accept-b')).status).toBe(200);
    expect((await call('POST', create, buyer, { name: 'Duplicate', intro: '' })).status).toBe(409);
    expect((await call('DELETE', root + '/' + current.agency!.id + '/members/' + current.membership!.membershipId,
      firstWins ? owner : second)).status).toBe(200);
  });

  it('binds roster, player details, media and decisions to one membership, even after rejoining', async () => {
    const members = root + '/' + firstId + '/members';
    expect((await get(members, buyer)).status).toBe(403);
    expect((await get(root + '/' + firstId + '/invitees/local_buyer_1', owner)).body.userId).toBe('local_buyer_1');
    expect((await accept((await invite()).body.invitationId)).status).toBe(200);
    const old = (await entry(buyer)).membership!.membershipId;
    const roster = (await get(members, buyer)).body.items.map(i => AgencyMemberSchema.parse(i));
    expect(roster).toHaveLength(2);
    expect(roster[0]).toMatchObject({ isOwner: true, platformRole: 'PLAYER' });
    expect((await get(members + '?filter=USERS&q=local_buyer_1', owner)).body.items).toHaveLength(1);
    expect((await remove(roster[0].membershipId)).body.error.code).toBe('AGENCY_OWNER_CANNOT_REMOVE_SELF');
    expect((await remove(old, buyer)).status).toBe(403);
    const submitted = await call('POST', '/api/player/applications', buyer, {
      type: 'FIRST_PLAYER', gameId: 'ludo', rulesAccepted: true, rulesVersion: 'v1', policyVersion: 'pol_v1',
      gameDetails: { introduction: 'A detailed introduction', screenshotKeys: [await upload(buyer, 'player_game_screenshot')] },
      presentation: { coverIntro: 'Welcome', coverImageKey: await upload(buyer, 'player_cover') },
      services: [{ name: 'Duo', description: 'Friendly games', unit: 'hour', unitPrice: 10 }],
    });
    expect(submitted.status).toBe(201);
    const path = '/api/player/applications/' + submitted.body.applicationId;
    const detail = (await get(path, owner)).body;
    expect(detail.membershipId).toBe(old);
    const evidence = detail.gameDetails.evidenceAttachments[0].accessPath;
    expect((await get(evidence, owner)).status).toBe(200);
    expect((await get(path, second)).status).toBe(403);
    expect((await get(root + '/' + firstId + '/player-applications', owner)).body.items).toHaveLength(1);
    expect(AgencyMembershipSchema.parse((await remove(old)).body).leaveMethod).toBe('OWNER_REMOVED');
    expect((await entry(buyer)).cooldownUntil).toBeNull();
    for (const rejoin of [false, true]) {
      if (rejoin) {
        expect((await accept((await invite()).body.invitationId)).status).toBe(200);
        expect((await entry(buyer)).membership!.membershipId).not.toBe(old);
        expect((await remove(old)).body.error.code).toBe('AGENCY_MEMBER_GONE');
      }
      expect((await get(path, owner)).status).toBe(403);
      expect((await get(evidence, owner)).status).toBe(404);
      expect((await call('POST', path + '/decision', owner, { action: 'APPROVE', expectedVersion: 1 })).status).toBe(403);
    }
    expect((await call('POST', path + '/decision', content, { action: 'APPROVE', expectedVersion: 1 })).body.source).toBe('PLATFORM');
    expect((await entry(buyer)).role).toBe('MEMBER');
  }, 30000);
});
