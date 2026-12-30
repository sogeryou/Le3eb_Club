import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, expect, it } from 'vitest';
import type { AppContext } from '../../backend/app/context.js';
import { registerGreetingRoutes } from '../../backend/routes/greetings.js';
import { defaultState } from '../../backend/state/jsonState.js';
import { validateSnapshot } from '../../scripts/pg-import.js';
import { GREETING_DAILY_LIMIT, GREETING_DAILY_RECEIVE_LIMIT, greetingText, GREETING_TEXT_IDS, riyadhDay } from '../../shared/greetings.js';

const DAY = 86_400_000;
// 2026-12-30 20:00 UTC is 23:00 in Riyadh: one hour before the Riyadh day ends.
const start = Date.UTC(2026, 11, 30, 20);
const servers: ReturnType<express.Application['listen']>[] = [];
afterEach(() => { for (const server of servers.splice(0)) server.close(); });

function fixture() {
  const state = defaultState();
  let now = start;
  let failSave = false;
  const user = (id: string, extra: Partial<(typeof state.users)[number]> = {}) => {
    state.users.push({ id, email: id + '@example.invalid', passwordHash: '', role: 'USER', username: 'Name ' + id, createdAt: now - DAY,
      region: 'ar', country: 'SA', nationality: 'SA', avatarUrl: `/avatars/${id}.png`, ...extra });
  };
  user('companion', { role: 'PLAYER', createdAt: now - 90 * DAY });
  user('pending', { role: 'PLAYER', createdAt: now - 90 * DAY });
  state.companions.push(
    { id: 'cp', userId: 'companion', status: 'APPROVED' } as (typeof state.companions)[number],
    { id: 'cp2', userId: 'pending', status: 'PENDING_REVIEW' } as (typeof state.companions)[number]);
  const blocks = new Set<string>();
  const greetings = state.greetings!;
  const ctx = {
    users: state.users, companions: state.companions, conversations: state.conversations, orders: state.orders,
    getUserById: (id: string) => state.users.find(row => row.id === id),
    getBanError: (row: { banModules?: Record<string, boolean> } | undefined, module: string) => row?.banModules?.[module] ? 'banned' : null,
    social: { blocked: (a: string, b: string) => blocks.has(a + '>' + b) || blocks.has(b + '>' + a), follows: () => false },
    persistState: () => { if (failSave) throw new Error('disk'); },
    authMiddleware: (req: express.Request, _res: express.Response, next: express.NextFunction) => {
      (req as express.Request & { authUserId?: string }).authUserId = String(req.headers['x-user']); next();
    },
    sendError: (res: express.Response, status: number, code: string, message: string) => res.status(status).json({ error: { code, message } }),
  } as unknown as AppContext;
  const app = express();
  app.use(express.json());
  registerGreetingRoutes(app, ctx, greetings, () => now);
  const server = app.listen(0);
  servers.push(server);
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
  const call = async (method: string, path: string, as: string, body?: unknown) => {
    const response = await fetch(origin + path, { method, headers: { 'content-type': 'application/json', 'x-user': as }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() };
  };
  const list = async (as = 'companion') => (await call('GET', '/api/greetings/new-users', as)).body as { users: { id: string }[]; remaining: number; limit: number };
  const greet = (userId: string, as = 'companion', textId = 'welcome') => call('POST', '/api/greetings', as, { userId, textId });
  return { state, greetings, user, blocks, call, list, greet, tick: (ms: number) => { now += ms; }, now: () => now, failing: (value: boolean) => { failSave = value; } };
}

it('lists only same-region accounts under seven days old, with a name and a picture and nothing else', async () => {
  const f = fixture();
  f.user('fresh');
  f.user('day6', { createdAt: f.now() - 7 * DAY + 60_000 });
  f.user('day7', { createdAt: f.now() - 7 * DAY });
  f.user('other-region', { region: 'tr' });
  f.user('no-region', { region: undefined });
  f.user('admin', { role: 'ADMIN' });
  f.user('frozen', { accountStatus: 'FROZEN' });
  f.user('held', { accountStatus: 'RISK_HOLD' });
  f.user('chat-banned', { banModules: { PRIVATE_CHAT: true } });
  f.user('leaving', { deletion: { requestedAt: 1 } as never });
  f.user('opted-out', { greetingsOff: true });
  f.user('blocked-me'); f.blocks.add('blocked-me>companion');
  f.user('i-blocked'); f.blocks.add('companion>i-blocked');
  f.user('known');
  f.state.conversations.push({ id: 'c1', participants: ['companion', 'known'], messages: [], readThrough: {}, createdAt: 1 });
  f.user('young-companion', { role: 'PLAYER' });

  const result = await f.call('GET', '/api/greetings/new-users', 'companion');
  expect(result.status).toBe(200);
  expect(result.body).toEqual({
    users: expect.arrayContaining([
      { id: 'fresh', name: 'Name fresh', avatarUrl: '/avatars/fresh.png' },
      { id: 'day6', name: 'Name day6', avatarUrl: '/avatars/day6.png' },
      { id: 'young-companion', name: 'Name young-companion', avatarUrl: '/avatars/young-companion.png' },
    ]),
    limit: GREETING_DAILY_LIMIT, remaining: GREETING_DAILY_LIMIT,
  });
  expect(result.body.users).toHaveLength(3);

  // Whoever is not listed cannot be greeted by asking for them directly, and the answer does not say why.
  for (const id of ['day7', 'other-region', 'no-region', 'admin', 'frozen', 'held', 'chat-banned', 'leaving', 'opted-out', 'blocked-me', 'i-blocked', 'known', 'companion', 'nobody']) {
    const refused = await f.greet(id);
    expect([id, refused.status, refused.body.error.code]).toEqual([id, 404, 'GREETING_USER_UNAVAILABLE']);
  }
  expect(f.greetings).toHaveLength(0);
});

it('lets only an approved companion in good standing read the list or greet', async () => {
  const f = fixture();
  f.user('fresh');
  f.user('plain', { createdAt: f.now() - 30 * DAY });
  for (const as of ['pending', 'plain', 'fresh', 'nobody']) {
    expect((await f.call('GET', '/api/greetings/new-users', as)).status).toBe(403);
    expect((await f.greet('fresh', as)).body.error.code).toBe('GREETING_FORBIDDEN');
  }
  f.state.users[0].banModules = { PRIVATE_CHAT: true };
  expect((await f.greet('fresh')).status).toBe(403);
  f.state.users[0].banModules = undefined;
  f.state.users[0].accountStatus = 'FROZEN';
  expect((await f.greet('fresh')).status).toBe(403);
  expect(f.greetings).toHaveLength(0);
});

it('sends one fixed line per person, records it, and never a second one', async () => {
  const f = fixture();
  f.user('fresh');
  for (const bad of [{ userId: 'fresh' }, { userId: 'fresh', textId: 'free text' }, { userId: 'fresh', textId: 'welcome', content: 'hello' }, {}]) {
    expect((await f.call('POST', '/api/greetings', 'companion', bad)).status).toBe(422);
  }
  f.failing(true);
  expect((await f.greet('fresh')).status).toBe(503);
  expect([f.greetings.length, f.state.conversations.length]).toEqual([0, 0]);
  f.failing(false);

  const sent = await f.greet('fresh', 'companion', 'play');
  expect(sent).toMatchObject({ status: 201, body: { remaining: GREETING_DAILY_LIMIT - 1, limit: GREETING_DAILY_LIMIT } });
  const [conversation] = f.state.conversations;
  expect(sent.body.conversationId).toBe(conversation.id);
  expect(conversation.participants).toEqual(['companion', 'fresh']);
  expect(conversation.messages).toEqual([{ sequence: 1, senderId: 'companion', content: greetingText('en', 'play'), createdAt: f.now(), greeting: { textId: 'play' } }]);
  expect(f.greetings).toEqual([{ id: expect.any(String), senderId: 'companion', recipientId: 'fresh', textId: 'play',
    day: '2026-12-30', conversationId: conversation.id, createdAt: f.now() }]);
  expect((await f.list()).users).toEqual([]);
  expect((await f.greet('fresh')).body.error.code).toBe('GREETING_ALREADY_SENT');
  f.tick(3 * DAY);
  expect((await f.greet('fresh', 'companion', 'help')).status).toBe(409);
  expect(conversation.messages).toHaveLength(1);
  // The record and the greeting message pass the database snapshot check.
  expect(validateSnapshot({ ...defaultState(), conversations: f.state.conversations, greetings: f.greetings }).greetings).toHaveLength(1);
  for (const id of GREETING_TEXT_IDS) for (const locale of ['en', 'ar', 'tr']) expect(greetingText(locale, id)).toMatch(/\S/);
});

it('stops at ten people a day, also under simultaneous requests, and starts again at midnight in Riyadh', async () => {
  const f = fixture();
  for (let index = 0; index < 14; index += 1) f.user('new' + index);
  const answers = await Promise.all(Array.from({ length: 13 }, (_, index) => f.greet('new' + index)));
  expect(answers.filter(answer => answer.status === 201)).toHaveLength(GREETING_DAILY_LIMIT);
  const refused = answers.filter(answer => answer.status !== 201);
  expect(refused.map(answer => [answer.status, answer.body.error.code])).toEqual(Array(3).fill([429, 'GREETING_DAILY_LIMIT']));
  expect(f.greetings).toHaveLength(GREETING_DAILY_LIMIT);
  expect(await f.list()).toMatchObject({ remaining: 0 });
  expect((await f.list()).users).toHaveLength(4);

  // 23:59 in Riyadh is still the same day; 00:00 is the next one, although it is 21:00 UTC on the 30th.
  f.tick(59 * 60_000);
  expect(riyadhDay(f.now())).toBe('2026-12-30');
  expect((await f.greet('new13')).status).toBe(429);
  f.tick(60_000);
  expect(riyadhDay(f.now())).toBe('2026-12-31');
  expect(new Date(f.now()).toISOString()).toBe('2026-12-30T21:00:00.000Z');
  expect(await f.list()).toMatchObject({ remaining: GREETING_DAILY_LIMIT });
  expect((await f.greet('new13')).status).toBe(201);
});

it('lets a person turn greetings off and on for their own account', async () => {
  const f = fixture();
  f.user('fresh');
  expect((await f.call('GET', '/api/greetings/settings', 'fresh')).body).toEqual({ allowGreetings: true });
  for (const bad of [{}, { allowGreetings: 'no' }, { allowGreetings: false, other: 1 }]) {
    expect((await f.call('PUT', '/api/greetings/settings', 'fresh', bad)).status).toBe(422);
  }
  f.failing(true);
  expect((await f.call('PUT', '/api/greetings/settings', 'fresh', { allowGreetings: false })).status).toBe(503);
  expect((await f.list()).users).toHaveLength(1);
  f.failing(false);
  expect((await f.call('PUT', '/api/greetings/settings', 'fresh', { allowGreetings: false })).body).toEqual({ allowGreetings: false });
  expect((await f.list()).users).toEqual([]);
  expect((await f.greet('fresh')).status).toBe(404);
  expect((await f.call('PUT', '/api/greetings/settings', 'fresh', { allowGreetings: true })).body).toEqual({ allowGreetings: true });
  expect((await f.list()).users).toHaveLength(1);
});

it('gives one new user at most five greetings a day from all companions, also under simultaneous requests', async () => {
  const f = fixture();
  f.user('fresh');
  f.user('other');
  for (let index = 0; index < 8; index += 1) {
    f.user('c' + index, { role: 'PLAYER', createdAt: f.now() - 90 * DAY });
    f.state.companions.push({ id: 'cp-c' + index, userId: 'c' + index, status: 'APPROVED' } as (typeof f.state.companions)[number]);
  }
  const answers = await Promise.all(Array.from({ length: 7 }, (_, index) => f.greet('fresh', 'c' + index)));
  expect(answers.filter(answer => answer.status === 201)).toHaveLength(GREETING_DAILY_RECEIVE_LIMIT);
  expect(answers.filter(answer => answer.status !== 201).map(answer => [answer.status, answer.body.error.code]))
    .toEqual(Array(2).fill([404, 'GREETING_USER_UNAVAILABLE']));
  expect(f.greetings.filter(row => row.recipientId === 'fresh')).toHaveLength(GREETING_DAILY_RECEIVE_LIMIT);
  // Full for today: gone from every list, the other new user stays.
  expect((await f.list('c7')).users.map(user => user.id)).toEqual(['other']);
  expect((await f.greet('fresh', 'c7')).status).toBe(404);

  // Back on the list at midnight in Riyadh, for a companion who has not greeted them yet.
  f.tick(59 * 60_000);
  expect((await f.list('c7')).users.map(user => user.id)).toEqual(['other']);
  f.tick(60_000);
  expect((await f.list('c7')).users.map(user => user.id).sort()).toEqual(['fresh', 'other']);
  expect((await f.list('c0')).users.map(user => user.id)).toEqual(['other']);
  expect((await f.greet('fresh', 'c7')).status).toBe(201);
});

it('lists ordinary users only, newest first, and fills the list from further back as people are greeted', async () => {
  const f = fixture();
  f.user('admin', { role: 'ADMIN' });
  f.user('newCompanion', { role: 'PLAYER' });
  f.state.companions.push({ id: 'cp-new', userId: 'newCompanion', status: 'APPROVED' } as (typeof f.state.companions)[number]);
  f.user('applicant', { role: 'PLAYER', createdAt: f.now() - 5 * DAY });
  f.state.companions.push({ id: 'cp-app', userId: 'applicant', status: 'PENDING_REVIEW' } as (typeof f.state.companions)[number]);
  for (let index = 0; index < 52; index += 1) f.user('u' + String(index).padStart(2, '0'), { createdAt: f.now() - DAY - index * 60_000 });
  const first = (await f.list()).users.map(user => user.id);
  expect(first).toHaveLength(50);
  expect(first.slice(0, 3)).toEqual(['u00', 'u01', 'u02']);
  expect(first).not.toContain('admin');
  expect(first).not.toContain('newCompanion');
  expect((await f.greet('newCompanion')).status).toBe(404);
  expect((await f.greet('admin')).status).toBe(404);

  expect((await f.greet('u00')).status).toBe(201);
  const second = (await f.list()).users.map(user => user.id);
  expect(second).toHaveLength(50);
  expect(second[0]).toBe('u01');
  expect(second).not.toContain('u00');
  expect(second.at(-1)).toBe('u50');
});
