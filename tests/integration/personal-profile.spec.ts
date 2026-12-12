import { afterAll, beforeAll, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

let app: Awaited<ReturnType<typeof isolatedApp>>;

beforeAll(async () => { app = await isolatedApp(); }, 30_000);
afterAll(async () => { await app?.stop(); });

const me = '/api/profile/me';
const playlink = me + '/playlinks/pubg';
const ownerId = 'local_buyer_1';
const publicProfile = '/api/community/people/' + ownerId;

function request(path: string, token?: string, method = 'GET', data?: object) {
  return fetch(app.origin + path, {
    method,
    headers: {
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}),
    },
    body: data && JSON.stringify(data),
  });
}

async function login(account: string) {
  const response = await request('/api/auth/login', undefined, 'POST', {
    email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  });
  expect(response.ok).toBe(true);
  return (await response.json()).token as string;
}

it('saves owner profile and game cards, protects private fields, and applies block visibility', async () => {
  const [owner, visitor, other] = await Promise.all([login('buyer1'), login('pubg'), login('buyer2')]);
  const read = () => request(me, owner).then(response => response.json());
  expect((await request(me)).status).toBe(401);
  expect(await read()).toMatchObject({ id: ownerId, bio: '', country: 'SA', birthDate: null, gender: null, playlinks: [] });
  expect((await request(me, owner, 'PATCH', { username: 'bad 🌟' })).status).toBe(422);
  expect((await request(me, visitor, 'PATCH', { id: ownerId, username: 'Wrong Owner' })).status).toBe(422);
  expect((await request(me, owner, 'PATCH', { birthDate: '2000-01-01' })).status).toBe(422);
  const legacyPublic = '/api/community/people/local_player_pubg';
  const legacy = await request(legacyPublic, owner).then(response => response.json());
  expect(legacy.bio).not.toBe('');
  expect(await (await request(me, visitor)).json()).toMatchObject({ bio: legacy.bio });
  expect((await request(me, visitor, 'PATCH', { bio: '' })).status).toBe(200);
  expect(await (await request(legacyPublic, owner)).json()).toMatchObject({ bio: '' });
  const draft = { username: 'لُعبة ١٢', country: 'AE', bio: 'Squad games' };
  expect((await request(me, owner, 'PATCH', draft)).status).toBe(200);
  expect(await read()).toMatchObject(draft);
  const viewed = await request(publicProfile, visitor).then(response => response.json());
  expect(viewed).toMatchObject({ name: draft.username, bio: draft.bio, playlinks: [] });
  for (const key of ['birthDate', 'country', 'gender', 'email', 'phone', 'googleSubject']) expect(viewed).not.toHaveProperty(key);

  expect((await request(playlink, owner, 'PUT', { nickname: ' ' })).status).toBe(422);
  expect((await request(playlink, owner, 'PUT', { nickname: 'Squad One', posterUrl: 'https://example.com' })).status).toBe(422);
  expect((await request(playlink, owner, 'PUT', { nickname: 'Squad One' })).status).toBe(200);
  for (const invalid of [{ platform: 'Mobile' }, { role: 'ADC' }, { rank: 'Iron' }, { server: 'Mars' }, { style: 'Passive' }, { rank: ' Gold ' }]) {
    expect((await request(playlink, owner, 'PUT', { nickname: 'Invalid', ...invalid })).status).toBe(422);
  }
  expect((await read()).playlinks[0].nickname).toBe('Squad One');
  expect((await request(playlink, owner, 'PUT', { nickname: 'Squad Two', rank: 'Gold' })).status).toBe(200);
  expect(await (await request(publicProfile, visitor)).json()).toMatchObject({
    playlinks: [{ id: 'pubg', nickname: 'Squad Two', gameName: 'PUBG Mobile', posterUrl: '/games/pubg.svg', rank: 'Gold' }],
  });
  expect(await (await request(me, visitor)).json()).toMatchObject({ playlinks: [] });
  expect(app.state().users.find((user: { id: string }) => user.id === ownerId)).toMatchObject({ username: draft.username, country: draft.country, profileBio: draft.bio, playlinks: [{ id: 'pubg', nickname: 'Squad Two' }] });
  expect((await request('/api/relationships', owner, 'PUT', { action: 'block', userId: 'local_player_pubg' })).status).toBe(200);
  expect((await request(publicProfile, visitor)).status).toBe(404);
  expect((await request(publicProfile, other)).status).toBe(200);
  expect((await request(playlink, owner, 'DELETE')).status).toBe(204);
  expect((await request(playlink, owner, 'DELETE')).status).toBe(204);
  expect(await (await request(publicProfile, other)).json()).toMatchObject({ playlinks: [] });
});

it('accepts configured options across the catalog and rejects cross-game fields', async () => {
  const { GAME_CATALOG } = await import('../../shared/games.js');
  const owner = await login('buyer2');
  for (const game of GAME_CATALOG) {
    const path = me + '/playlinks/' + game.id;
    const choices = Object.fromEntries(Object.entries(game.options!).map(([key, values]) => [key, values.at(-1)]));
    const response = await request(path, owner, 'PUT', { nickname: 'Nova', ...choices });
    expect(response.status, game.id).toBe(200);
    expect((await response.json()).playlinks[0]).toMatchObject({ id: game.id, ...choices });
    for (const field of ['rank', 'role', 'server', 'platform', 'style']) {
      expect((await request(path, owner, 'PUT', { nickname: 'Nova', [field]: 'invalid' })).status, game.id + field).toBe(422);
    }
  }
  for (const [game, field] of [['codm', { server: 'Europe' }], ['fc', { style: 'Carry' }], ['roblox', { platform: 'Switch' }], ['lol', { platform: 'PC' }], ['val', { role: 'Jungle' }]] as const) {
    expect((await request(me + '/playlinks/' + game, owner, 'PUT', { nickname: 'Nova', ...field })).status).toBe(422);
  }
}, 30_000);
