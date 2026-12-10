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
  expect(await read()).toMatchObject({ id: ownerId, bio: '', country: null, birthDate: null, gender: null, playlinks: [] });
  expect((await request(me, owner, 'PATCH', { username: 'bad 🌟' })).status).toBe(422);
  expect((await request(me, visitor, 'PATCH', { id: ownerId, username: 'Wrong Owner' })).status).toBe(422);
  expect((await request(me, owner, 'PATCH', { birthDate: '2000-01-01' })).status).toBe(422);
  const legacyPublic = '/api/community/people/local_player_pubg';
  const legacy = await request(legacyPublic, owner).then(response => response.json());
  expect(legacy.bio).not.toBe('');
  expect(await (await request(me, visitor)).json()).toMatchObject({ bio: legacy.bio });
  expect((await request(me, visitor, 'PATCH', { bio: '' })).status).toBe(200);
  expect(await (await request(legacyPublic, owner)).json()).toMatchObject({ bio: '' });
  const draft = { username: 'لُعبة ١٢', country: 'SA', bio: 'Squad games' };
  expect((await request(me, owner, 'PATCH', draft)).status).toBe(200);
  expect(await read()).toMatchObject(draft);
  const viewed = await request(publicProfile, visitor).then(response => response.json());
  expect(viewed).toMatchObject({ name: draft.username, bio: draft.bio, playlinks: [] });
  for (const key of ['birthDate', 'country', 'gender', 'email', 'phone', 'googleSubject']) expect(viewed).not.toHaveProperty(key);

  expect((await request(playlink, owner, 'PUT', { nickname: ' ' })).status).toBe(422);
  expect((await request(playlink, owner, 'PUT', { nickname: 'Squad One', posterUrl: 'https://example.com' })).status).toBe(422);
  expect((await request(playlink, owner, 'PUT', { nickname: 'Squad One' })).status).toBe(200);
  expect((await request(playlink, owner, 'PUT', { nickname: 'Squad Two', platform: 'Mobile' })).status).toBe(200);
  expect(await (await request(publicProfile, visitor)).json()).toMatchObject({
    playlinks: [{ id: 'pubg', nickname: 'Squad Two', gameName: 'PUBG Mobile', posterUrl: '/game-pubg.jpg', platform: 'Mobile' }],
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
