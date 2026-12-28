import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { validateSnapshot } from '../../scripts/pg-import.js';
import type { PersistedState } from '../../backend/domain/types.js';

describe.sequential('private community pages', () => {
  let app: IsolatedApp;
  let buyer: string, author: string, other: string, admin: string;
  const posts = '/api/community/posts';
  const favorites = '/api/community/favorites';
  const authorId = 'local_player_pubg';
  const call = async (path: string, token = buyer, method = 'GET', body?: object) => {
    const response = await fetch(app.origin + path, { method, headers: {
      'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}),
    }, body: body && JSON.stringify(body) });
    return { status: response.status, data: await response.json(), cache: response.headers.get('cache-control') };
  };
  const favorite = (id: string, favorited: boolean, token = buyer) =>
    call(posts + '/' + id + '/favorite', token, 'PUT', { favorited });
  const ids = (items: { id: string }[]) => items.map(row => row.id);
  const relation = (action: string) => call('/api/relationships', buyer, 'PUT', { userId: authorId, action });
  beforeAll(async () => {
    app = await isolatedApp();
    await app.restart({}, () => {
      const state: PersistedState = app.state();
      state.users.find(user => user.id === 'local_player_fc')!.region = 'tr';
      state.communityPosts = Array.from({ length: 23 }, (_, i) => ({
        id: 'p' + String(i).padStart(2, '0'), clientId: randomUUID(), userId: authorId,
        content: 'Unique body ' + i, timestamp: 10, gameId: i ? 'pubg' : null, imageMimes: [], likedBy: [], comments: [],
      }));
      state.communityPosts.push({ ...state.communityPosts[0], id: 'foreign', userId: 'local_player_fc' },
        { ...state.communityPosts[0], id: 'gone', accountDeletedAt: 20 },
        { ...state.communityPosts[0], id: 'deleted', deletedAt: 20 });
      writeFileSync(join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    [buyer, author, other, admin] = await Promise.all(['buyer1', 'pubg', 'buyer2', 'admin'].map(async name =>
      (await call('/api/auth/login', '', 'POST', { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).data.token));
  }, 60000);
  afterAll(async () => { await app?.stop(); });

  it('keeps legacy arrays, filters before paging, rejects invalid and out-of-scope cursors', async () => {
    const legacy = (await call(posts)).data;
    expect(legacy).toHaveLength(23);
    expect((await call(posts + '?feed=following')).data).toEqual([]);
    expect((await relation('follow')).status).toBe(200);
    expect((await call(posts + '?feed=following&author=' + authorId)).data).toEqual(legacy);
    const path = posts + '?feed=following&gameId=pubg&q=pUbG%20pLaYeR';
    const first = await call(path);
    expect(first.data.items).toEqual(legacy.slice(0, 20));
    const next = '&cursor=' + first.data.nextCursor;
    expect((await call(path + next)).data).toEqual({ items: legacy.slice(20, 22), nextCursor: null });
    expect((await call(path + next, other)).status).toBe(400);
    expect((await call(posts + '?feed=latest' + next)).status).toBe(400);
    expect((await call(posts + '?q=UNIQUE%20body%2022')).data.items).toEqual([legacy[0]]);
    expect((await call(posts + '?feed=latest&limit=100')).data.items).toEqual(legacy);
    for (const bad of ['limit=0', 'limit=101', 'limit=1.2', 'cursor=bad', 'feed=unknown', 'q=a&q=b']) {
      expect((await call(posts + '?' + bad)).status, bad).toBe(400);
    }
    for (const id of ['foreign', 'gone', 'deleted']) {
      expect((await favorite(id, true)).status).toBe(404);
      for (const suffix of ['/share', '/comments']) expect((await call(posts + '/' + id + suffix + '?region=tr')).status).toBe(404);
    }
  });

  it('freezes hot order despite likes and rechecks takedowns between pages', async () => {
    const like = (id: string, token: string) => call(posts + '/' + id + '/like', token, 'PUT', { liked: true });
    await like('p00', buyer);
    const path = posts + '?feed=hot&limit=1';
    const first = (await call(path)).data;
    expect(ids(first.items)).toEqual(['p00']);
    await like('p01', buyer);
    await like('p01', other);
    expect(ids((await call(path)).data.items)).toEqual(['p01']);
    expect((await call('/api/admin/moderation/posts/p22/takedown', admin, 'POST', { reasonCode: 'SPAM' })).status).toBe(200);
    expect(ids((await call(path + '&cursor=' + first.nextCursor)).data.items)).toEqual(['p21']);
    expect((await call(posts + '/p22/share', author)).status).toBe(404);
    expect((await favorite('p22', true, author)).status).toBe(404);
    expect((await call(posts + '?q=body%2022', author)).data.items).toEqual([]);
  });

  it('pages individual comments and replies without exposing hidden parents', async () => {
    const path = posts + '/p02/comments';
    const add = (content: string, replyToId?: string) => call(path, buyer, 'POST', { clientId: randomUUID(), content, replyToId });
    const parent = (await add('parent')).data.commentsList[0].id;
    await add('reply', parent);
    await add('tail');
    const first = (await call(path + '?limit=1')).data;
    expect(ids(first.items)).toEqual([parent]);
    const next = '?cursor=' + first.nextCursor;
    expect((await call(path + next)).data.items[0]).toMatchObject({ threadId: parent, replyToId: parent });
    expect((await call(posts + '/p03/comments' + next)).status).toBe(400);
    expect((await call(path + next, other)).status).toBe(400);
    expect((await call(path + '/' + parent, buyer, 'DELETE')).status).toBe(200);
    const rest = (await call(path + next)).data;
    expect(rest.items).toHaveLength(2);
    expect(rest.nextCursor).toBeNull();
    expect(JSON.stringify(rest)).not.toContain(parent);
    expect(rest.items[0]).not.toHaveProperty('replyToUserName');
  });

  it('isolates and persists favorites, enforces access on share and on every subsequent read', async () => {
    const path = posts + '/p03';
    for (const route of [favorites, path + '/share', path + '/comments']) expect((await call(route, '')).status).toBe(401);
    expect((await call(path + '/favorite', buyer, 'PUT', { userId: authorId, favorited: true })).status).toBe(400);
    const attempts = await Promise.all([favorite('p03', true), favorite('p03', true)]);
    expect(attempts.map(r => r.data.isFavorited)).toEqual([true, true]);
    await app.restart();
    const state = validateSnapshot(app.state());
    expect(state.communityPosts.find(post => post.id === 'p03')?.favoritedBy).toEqual(['local_buyer_1']);
    expect(ids((await call(favorites)).data.items)).toEqual(['p03']);
    expect((await call(favorites + '?userId=local_buyer_1', other)).data.items).toEqual([]);
    const peer = (await call(path, author)).data;
    expect(peer.isFavorited).toBe(false);
    expect(peer).not.toHaveProperty('favoritedBy');
    expect(await call(path + '/share')).toMatchObject({ data: { url: '/?postId=p03' }, cache: 'private, no-store' });
    for (let i = 0; i < 2; i++) expect((await favorite('p03', false)).data.isFavorited).toBe(false);
    expect((await call(favorites)).data.items).toEqual([]);
    await favorite('p03', true);
    await favorite('p04', true);
    const cursor = (await call(favorites + '?limit=1')).data.nextCursor;
    expect((await relation('block')).status).toBe(200);
    expect((await call(favorites + '?cursor=' + cursor)).data).toEqual({ items: [], nextCursor: null });
    for (const suffix of ['', '/share', '/comments']) expect((await call(path + suffix)).status).toBe(404);
    expect((await favorite('p03', true)).status).toBe(404);
  }, 30000);
});
