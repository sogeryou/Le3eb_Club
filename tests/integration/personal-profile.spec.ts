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
  expect((await request(me, owner, 'PATCH', { gender: 'M' })).status).toBe(422);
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
  for (const invalid of [{ platform: 'Mobile' }, { role: 'ADC' }, { rank: 'Iron' }, { server: 'Mars' }, { rank: ' Gold ' }]) {
    expect((await request(playlink, owner, 'PUT', { nickname: 'Invalid', ...invalid })).status).toBe(422);
  }
  expect((await read()).playlinks[0].nickname).toBe('Squad One');
  expect((await request(playlink, owner, 'PUT', { nickname: 'Squad Two', rank: 'Gold' })).status).toBe(200);
  expect(await (await request(publicProfile, visitor)).json()).toMatchObject({
    playlinks: [{ id: 'pubg', nickname: 'Squad Two', gameName: 'PUBG Mobile', posterUrl: '/game-pubg.jpg', rank: 'Gold' }],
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
    for (const field of ['rank', 'role', 'server', 'platform']) {
      expect((await request(path, owner, 'PUT', { nickname: 'Nova', [field]: 'invalid' })).status, game.id + field).toBe(422);
    }
  }
  for (const [game, field] of [['codm', { server: 'Europe' }], ['roblox', { platform: 'Switch' }], ['lol', { platform: 'PC' }], ['val', { role: 'Jungle' }]] as const) {
    expect((await request(me + '/playlinks/' + game, owner, 'PUT', { nickname: 'Nova', ...field })).status).toBe(422);
  }
}, 30_000);

it('lets the owner change birthday and country, and refuses anyone under 18', async () => {
  const { latestBirthDate } = await import('../../shared/registration.js');
  const owner = await login('freefire');
  const patch = async (changes: object) => {
    const response = await request(me, owner, 'PATCH', changes);
    return { status: response.status, body: await response.json() };
  };
  const adult = latestBirthDate();
  const tooYoung = new Date(new Date(adult + 'T00:00:00Z').getTime() + 86_400_000).toISOString().slice(0, 10);

  expect(await patch({ birthDate: '1995-03-09', country: 'TR' })).toMatchObject({ status: 200, body: { birthDate: '1995-03-09', country: 'TR' } });
  expect(await patch({ birthDate: adult })).toMatchObject({ status: 200, body: { birthDate: adult } });
  // Malformed, too long, not a string, or before 1900: all answered with the birthday's own error code.
  for (const birthDate of [tooYoung, '2999-01-01', '1995-02-30', '95-03-09', '1995/03/09', '', '1995-03-09T00:00:00Z', ' 1995-03-09',
    '1899-12-31', '1000-01-01', 19950309, null, true, ['1995-03-09'], { year: 1995 }]) {
    expect(await patch({ birthDate }), JSON.stringify(birthDate)).toMatchObject({ status: 422, body: { error: { code: 'PROFILE_BIRTHDATE_INVALID' } } });
  }
  expect(await patch({ birthDate: '1900-01-01' })).toMatchObject({ status: 200, body: { birthDate: '1900-01-01' } });
  expect(await patch({ birthDate: adult })).toMatchObject({ status: 200, body: { birthDate: adult } });
  // A refused birthday changes nothing, including the other fields sent with it.
  expect(await patch({ birthDate: tooYoung, country: 'AE' })).toMatchObject({ status: 422 });
  expect(await patch({ country: 'XX' })).toMatchObject({ status: 422, body: { error: { code: 'PROFILE_INVALID' } } });
  const saved = app.state().users.find((user: { id: string }) => user.id === 'local_player_ff');
  expect(saved).toMatchObject({ birthDate: adult, country: 'TR', region: 'ar' });
  // Birthday and country stay private to the owner.
  const viewed = await (await request('/api/community/people/local_player_ff', await login('fc'))).json();
  expect(viewed).not.toHaveProperty('birthDate');
  expect(viewed).not.toHaveProperty('country');
});

it('stores play style as cleaned free text of up to 20 characters for any game', async () => {
  const owner = await login('fc');
  const put = async (game: string, fields: object) => {
    const response = await request(me + '/playlinks/' + game, owner, 'PUT', { nickname: 'Nova', ...fields });
    return { status: response.status, body: await response.json() };
  };
  const style = (result: { body: { playlinks: { id: string; style?: string }[] } }, game: string) =>
    result.body.playlinks.find(link => link.id === game)?.style;

  // Values from the old fixed list still save and read back unchanged.
  expect(style(await put('pubg', { style: 'Team-player' }), 'pubg')).toBe('Team-player');
  // Joined emoji, emoji-style symbols, keycaps and Persian words keep the invisible characters that hold them together.
  const joined = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466} \u2764\uFE0F 1\uFE0F\u20E3';
  expect(style(await put('pubg', { style: `\u200B${joined}\u200D ` }), 'pubg')).toBe(joined);
  const persian = '\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645';
  expect(style(await put('fc', { style: persian }), 'fc')).toBe(persian);
  // Free text, including for a game that never had a style list; whitespace and invisible characters are cleaned.
  const cleaned = await put('fc', { style: '  هجوم\u200b  سريع\n\u202e! ' });
  expect(cleaned.status).toBe(200);
  expect(style(cleaned, 'fc')).toBe('هجوم سريع !');
  expect(style(await put('pubg', { style: '12345678901234567890' }), 'pubg')).toBe('12345678901234567890');
  expect(style(await put('pubg', { style: '😀'.repeat(20) }), 'pubg')).toBe('😀'.repeat(20));
  // Blank means no play style.
  const blank = await put('pubg', { style: ' \u200b ' });
  expect(blank.status).toBe(200);
  expect(style(blank, 'pubg')).toBeUndefined();

  for (const tooLong of ['123456789012345678901', '😀'.repeat(21), 'x'.repeat(201)]) {
    expect((await put('pubg', { style: tooLong })).status, tooLong).toBe(422);
  }
  expect(await put('pubg', { style: '123456789012345678901' })).toMatchObject({ body: { error: { code: 'PLAYLINK_STYLE_INVALID' } } });
  expect((await put('pubg', { style: 7 })).status).toBe(422);

  expect((await put('pubg', { style: 'Rush B <3', rank: 'Gold' })).status).toBe(200);
  const visitor = await login('buyer2');
  const viewed = await (await request('/api/community/people/local_player_fc', visitor)).json();
  expect(viewed.playlinks).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'pubg', style: 'Rush B <3', rank: 'Gold' }),
    expect.objectContaining({ id: 'fc', style: 'هجوم سريع !' }),
  ]));
  // The companion card shows the style from the playlink of the companion's own game.
  const card = await (await request('/api/companions/local_cp_fc', visitor)).json();
  expect(card.gamePreferences).toMatchObject({ style: 'هجوم سريع !' });
});
