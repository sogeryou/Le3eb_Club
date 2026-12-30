import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { CONTENT_WORDLIST_BLOCKED_CODE } from '../../shared/moderation.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';

// Made-up placeholder terms only (this repository is public).
const WORDLIST = {
  version: 1,
  en: ['flam', { term: 'zorkblat', inflect: true }],
  ar: ['ممنوعتجريبي'],
  tr: [{ term: 'yasakifade', inflect: true }],
};
const BAD = 'zorkblat';

describe.sequential('content wordlist: service, application and agency text; changed fields only', () => {
  let app: IsolatedApp;
  let dir: string;
  let admin: string, player: string, buyer: string, other: string;

  const call = async (method: string, url: string, token?: string, data?: object, key: string = randomUUID()) => {
    const res = await fetch(app.origin + url, { method, headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json', 'Idempotency-Key': key,
    }, body: data && JSON.stringify(data) });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const upload = async (token: string, purpose: string) => {
    const { body } = await call('POST', '/api/uploads/signed', token, { purpose, mime: 'image/png' });
    const res = await fetch(app.origin + body.url, { method: 'PUT',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'image/png' }, body: Buffer.from('89504e470d0a1a0a', 'hex') });
    expect(res.status).toBe(204);
    return body.key as string;
  };
  /** Rewrites stored data while the server is down: how text saved under older rules is planted. */
  const restart = (edit: (state: any) => void) => app.restart({}, () => {
    const file = path.join(app.root, 'backend/data/storage.json');
    const state = JSON.parse(readFileSync(file, 'utf8'));
    edit(state);
    writeFileSync(file, JSON.stringify(state));
  });
  const refused = (result: { status: number; body: any }, field: string) => {
    expect(result.status).toBe(422);
    expect(result.body.error.code).toBe(CONTENT_WORDLIST_BLOCKED_CODE);
    expect(result.body.error.details).toEqual({ field });
    expect(JSON.stringify(result.body)).not.toContain(BAD);
  };

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'le3eb-wordlist-rules-'));
    const file = path.join(dir, 'wordlist.json');
    writeFileSync(file, JSON.stringify(WORDLIST), 'utf8');
    // Existing self-service installations retain their application workflow during migration.
    app = await isolatedApp({ seeded: true, env: { AGENCY_CREATION_POLICY: 'self-service', CONTENT_WORDLIST_PATH: file } });
    [admin, player, buyer, other] = await Promise.all(['admin', 'pubg', 'buyer1', 'buyer2'].map(async name =>
      (await call('POST', '/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).body.token));
  }, 90_000);

  afterAll(async () => {
    await app?.stop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('refuses a service name or description, on create and on edit, and writes nothing', async () => {
    const policyVersion = (await call('GET', '/api/player/games/pubg/policy', player)).body.policyVersion;
    const service = { name: 'Ranked squad', description: 'Climb together', unit: 'hour', unitPrice: 60, policyVersion };
    const before = app.state().companionServices;

    refused(await call('POST', '/api/player/games/pubg/services', player, { ...service, name: `${BAD} squad` }), 'name');
    refused(await call('POST', '/api/player/games/pubg/services', player, { ...service, description: `Play ${BAD}s` }), 'description');
    refused(await call('PATCH', '/api/player/services/local_cp_pubg', player, { name: `Z.O.R.K.B.L.A.T` }), 'name');
    refused(await call('PATCH', '/api/player/services/local_cp_pubg', player, { description: `الممنوعتجريبي` }), 'description');
    expect(app.state().companionServices).toEqual(before);

    const renamed = await call('PATCH', '/api/player/services/local_cp_pubg', player, { name: 'Calm ranked squad' });
    expect(renamed.status).toBe(200);
  });

  it('refuses play style and first-service text in an application, and accepts it once cleaned', async () => {
    const policyVersion = (await call('GET', '/api/player/games/ludo/policy', buyer)).body.policyVersion;
    const form = {
      type: 'FIRST_PLAYER', gameId: 'ludo', rulesAccepted: true, rulesVersion: 'v1', policyVersion,
      gameDetails: { gameAccountId: 'NovaLudo', style: 'Calm', introduction: 'Friendly experienced Ludo teammate',
        screenshotKeys: [await upload(buyer, 'player_game_screenshot')] },
      presentation: { coverIntro: 'Clean welcoming caption', coverImageKey: await upload(buyer, 'player_cover') },
      services: [{ name: 'Duo match', description: 'Fun matches together', unitPrice: 10, unit: 'match' }],
    };
    const count = app.state().playerApplications.length;
    const submit = (change: object) => call('POST', '/api/player/applications', buyer, { ...form, ...change });

    refused(await submit({ gameDetails: { ...form.gameDetails, style: BAD } }), 'style');
    refused(await submit({ services: [{ ...form.services[0], name: `${BAD} duo` }] }), 'name');
    refused(await submit({ services: [{ ...form.services[0], description: `With yasakifadeler` }] }), 'description');
    expect(app.state().playerApplications.length).toBe(count);

    expect((await submit({})).status).toBe(201);
    expect(app.state().playerApplications.length).toBe(count + 1);
  }, 30_000);

  it('refuses an agency name or introduction on creation and on a profile change', async () => {
    const create = '/api/agencies/applications';
    const count = app.state().agencyApplications.length;
    refused(await call('POST', create, player, { name: `${BAD} club`, intro: '' }), 'name');
    refused(await call('POST', create, player, { name: 'Night Owls', intro: `We are ${BAD}s` }), 'intro');
    expect(app.state().agencyApplications.length).toBe(count);

    const created = await call('POST', create, player, { name: 'Night Owls', intro: 'Evening squads' });
    expect(created.status).toBe(201);
    const approved = await call('POST', '/api/admin/agencies/create-applications/' + created.body.applicationId + '/decision', admin,
      { action: 'APPROVE', expectedVersion: 1 });
    expect(approved.status).toBe(200);
    const agencyId = (await call('GET', '/api/agencies/me', player)).body.agency.id as string;
    const change = '/api/agencies/' + agencyId + '/profile-changes';

    refused(await call('POST', change, player, { name: `${BAD} owls`, intro: 'Evening squads' }), 'name');
    refused(await call('POST', change, player, { name: 'Night Owls', intro: `الممنوعتجريبي` }), 'intro');

    // An introduction saved under older rules does not stop the owner from changing the name.
    await restart(state => { state.agencies.find((a: any) => a.id === agencyId).profile.intro = `Old ${BAD} intro`; });
    const renamed = await call('POST', change, player, { name: 'Night Owls Club', intro: `Old ${BAD} intro` });
    expect(renamed.status).toBe(201);
  }, 60_000);

  it('checks only the text a request changes', async () => {
    await restart(state => {
      const user = state.users.find((u: any) => u.id === 'local_buyer_2');
      user.username = BAD;
      user.profileBio = `Old ${BAD} bio`;
      user.playlinks = [{ id: 'pubg', gameName: 'PUBG Mobile', posterUrl: '', nickname: BAD, style: BAD }];
      const service = state.companionServices.find((s: any) => s.id === 'local_cp_pubg');
      service.description = `Old ${BAD} description`;
      const game = state.companionGames.find((g: any) => g.userId === 'local_player_pubg' && g.gameId === 'pubg');
      game.introduction = `Old ${BAD} introduction for squads`;
    });

    // Profile: the saved nickname and bio are sent back unchanged with another field.
    const profile = '/api/profile/me';
    expect((await call('PATCH', profile, other, { username: BAD, bio: `Old ${BAD} bio`, country: 'AE' })).status).toBe(200);
    expect((await call('PATCH', profile, other, { username: 'Fresh_Name', bio: `Old ${BAD} bio` })).status).toBe(200);
    refused(await call('PATCH', profile, other, { bio: `New ${BAD} bio` }), 'bio');
    refused(await call('PATCH', profile, other, { username: `${BAD}s` }), 'username');

    // Playlink: keeping the saved nickname and style is fine; new blocked text is not.
    const playlink = '/api/profile/me/playlinks/pubg';
    expect((await call('PUT', playlink, other, { nickname: BAD, style: BAD })).status).toBe(200);
    refused(await call('PUT', playlink, other, { nickname: BAD, style: `${BAD} duo` }), 'style');

    // Service: a new price or name goes through although the saved description would now be refused.
    const service = '/api/player/services/local_cp_pubg';
    expect((await call('PATCH', service, player, { name: 'Evening squad', description: `Old ${BAD} description` })).status).toBe(200);

    // Approved game profile: the unchanged introduction is not checked again; a changed caption is.
    const policy = (await call('GET', '/api/player/games/pubg/policy', player)).body;
    const choices = Object.fromEntries((policy.fields as Array<{ field: string; visible: boolean; options?: string[] }>)
      .filter(f => f.visible && f.options?.length).map(f => [f.field, f.options![0]]));
    const edit = {
      type: 'EDIT_GAME_PROFILE', gameId: 'pubg', rulesAccepted: true, rulesVersion: 'v1', policyVersion: policy.policyVersion,
      gameDetails: { gameAccountId: 'PubgAce', ...choices, style: 'Friendly', introduction: `Old ${BAD} introduction for squads`,
        screenshotKeys: [await upload(player, 'player_game_screenshot')] },
      presentation: { coverIntro: 'A new clean caption', coverImageKey: await upload(player, 'player_cover') },
    };
    refused(await call('POST', '/api/player/applications', player,
      { ...edit, presentation: { ...edit.presentation, coverIntro: `New ${BAD} caption` } }), 'coverIntro');
    expect((await call('POST', '/api/player/applications', player, edit)).status).toBe(201);
  }, 60_000);

  it('recognises Arabic prefixes always and endings only on marked terms', async () => {
    const save = (bio: string) => call('PATCH', '/api/profile/me', buyer, { bio });
    for (const bio of ['الممنوعتجريبي', 'والممنوعتجريبي هنا', 'بالممنوعتجريبي', 'two zorkblats', 'iki yasakifadeler', 'yasakifadesiniz']) {
      refused(await save(bio), 'bio');
    }
    // "flam" is not marked, so its plural is ordinary text.
    expect((await save('two flams')).status).toBe(200);
  });
});
