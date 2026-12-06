import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

let app: Awaited<ReturnType<typeof isolatedApp>>;
let author: string;
let reader: string;
const path = '/api/community/posts';

beforeAll(async () => {
  app = await isolatedApp();
  const login = async (account: string) => {
    const response = await fetch(app.origin + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD }),
    });
    expect(response.ok).toBe(true);
    return (await response.json()).token as string;
  };
  [author, reader] = await Promise.all([login('buyer1'), login('buyer2')]);
}, 30_000);
afterAll(async () => { if (app) await app.stop(); });

function api(endpoint: string, token?: string, method = 'GET', body?: FormData | object) {
  const headers = new Headers(token ? { Authorization: 'Bearer ' + token } : undefined);
  if (body && !(body instanceof FormData)) headers.set('Content-Type', 'application/json');
  return fetch(app.origin + endpoint, { method, headers, body: body instanceof FormData ? body : body && JSON.stringify(body) });
}

function post(metadata: object, bytes: Uint8Array<ArrayBuffer> | null = null) {
  const form = new FormData();
  form.set('metadata', JSON.stringify(metadata));
  if (bytes) form.append('images', new Blob([bytes], { type: 'image/jpeg' }), 'match.jpg');
  return form;
}

it('publishes to a shared feed, validates images, and saves idempotent reactions and threaded comments', async () => {
  const draft = { clientId: randomUUID(), content: 'One squad, one plan', gameId: 'pubg' };
  expect((await api(path, undefined, 'POST', post(draft))).status).toBe(401);
  expect((await api(path, author, 'POST', post({ ...draft, gameId: 'not-a-game' }))).status).toBe(400);
  expect((await api(path, author, 'POST', post(draft, new Uint8Array([1, 2, 3])))).status).toBe(400);
  const photo = new Uint8Array(readFileSync('client/public/game-pubg.jpg'));
  const created = await api(path, author, 'POST', post(draft, photo));
  expect(created.status).toBe(201);
  const published = await created.json();
  const detail = path + '/' + published.id;
  expect(published).toMatchObject({ content: draft.content, gameId: 'pubg', userId: 'local_buyer_1' });
  expect((await (await api(path, reader)).json())[0].id).toBe(published.id);
  expect((await (await api(path, author, 'POST', post(draft, photo))).json()).id).toBe(published.id);
  expect((await api(published.images[0])).status).toBe(401);
  const image = await api(published.images[0], reader);
  expect(image.headers.get('content-type')).toMatch('image/jpeg');
  expect(new Uint8Array(await image.arrayBuffer())).toEqual(photo);

  expect((await api(detail + '/like', undefined, 'PUT', { liked: true })).status).toBe(401);
  for (let attempt = 0; attempt < 2; attempt++) {
    expect(await (await api(detail + '/like', reader, 'PUT', { liked: true })).json()).toMatchObject({ likes: 1, isLiked: true });
  }
  expect(await (await api(detail, author)).json()).toMatchObject({ likes: 1, isLiked: false });
  expect(await (await api(detail + '/like', reader, 'PUT', { liked: false })).json()).toMatchObject({ likes: 0, isLiked: false });

  const comment = { clientId: randomUUID(), content: 'Nice shot' };
  const commented = await (await api(detail + '/comments', reader, 'POST', comment)).json();
  expect(commented.comments).toBe(1);
  const commentId = commented.commentsList[0].id;
  const reply = { clientId: randomUUID(), content: 'Thanks!', replyToId: commentId };
  expect((await api(detail + '/comments', author, 'POST', { ...reply, replyToId: randomUUID() })).status).toBe(404);
  const replied = await (await api(detail + '/comments', author, 'POST', reply)).json();
  expect(replied.commentsList[0].replies[0]).toMatchObject({ content: 'Thanks!', replyToUserName: '[LOCAL] Buyer 2' });
  expect(await (await api(detail + '/comments', author, 'POST', reply)).json()).toMatchObject({ comments: 2 });
  const replyId = replied.commentsList[0].replies[0].id;
  const commentLike = (id: string) => detail + '/comments/' + id + '/like';
  expect((await api(commentLike(commentId), undefined, 'PUT', { liked: true })).status).toBe(401);
  expect((await api(commentLike(randomUUID()), author, 'PUT', { liked: true })).status).toBe(404);
  for (let attempt = 0; attempt < 2; attempt++) {
    const liked = await (await api(commentLike(commentId), author, 'PUT', { liked: true })).json();
    expect(liked.commentsList[0]).toMatchObject({ likes: 1, isLiked: true });
  }
  const otherViewer = await (await api(detail, reader)).json();
  expect(otherViewer.comments).toBe(2);
  expect(otherViewer.commentsList[0]).toMatchObject({ likes: 1, isLiked: false });
  const likedReply = await (await api(commentLike(replyId), reader, 'PUT', { liked: true })).json();
  expect(likedReply.commentsList[0].replies[0]).toMatchObject({ likes: 1, isLiked: true });
  const unlikedReply = await (await api(commentLike(replyId), reader, 'PUT', { liked: false })).json();
  expect(unlikedReply.commentsList[0].replies[0]).toMatchObject({ likes: 0, isLiked: false });
  expect(app.state().communityPosts).toHaveLength(1);
  expect(app.state().communityPosts[0].comments).toHaveLength(2);
}, 20_000);
