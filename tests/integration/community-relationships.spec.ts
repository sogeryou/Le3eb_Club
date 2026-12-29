import { randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

let app: Awaited<ReturnType<typeof isolatedApp>>;
let buyer: string;
let player: string;
let other: string;
const posts = '/api/community/posts';
const relationships = '/api/relationships';
const playerId = 'local_player_pubg';
const buyerId = 'local_buyer_1';

function request(route: string, token?: string, method = 'GET', body?: FormData | object, origin = app.origin) {
  const headers = new Headers(token ? { Authorization: 'Bearer ' + token } : undefined);
  if (body && !(body instanceof FormData)) headers.set('Content-Type', 'application/json');
  return fetch(origin + route, { method, headers, body: body instanceof FormData ? body : body && JSON.stringify(body) });
}

async function login(account: string, origin = app.origin) {
  const response = await request('/api/auth/login', undefined, 'POST', {
    email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  }, origin);
  expect(response.ok).toBe(true);
  return (await response.json()).token as string;
}

async function publish(token: string, content: string) {
  const form = new FormData();
  form.set('metadata', JSON.stringify({ clientId: randomUUID(), content, gameId: 'pubg' }));
  const response = await request(posts, token, 'POST', form);
  expect(response.status).toBe(201);
  return (await response.json()).id as string;
}

beforeAll(async () => {
  app = await isolatedApp();
  [buyer, player, other] = await Promise.all([login('buyer1'), login('pubg'), login('buyer2')]);
}, 30_000);
afterAll(async () => { if (app) await app.stop(); });

it('keeps public discovery available when the staging gateway uses Basic auth', async () => {
  const headers = { 'Accept-Language': 'ar', Authorization: 'Basic ' + Buffer.from('staging:integration-test').toString('base64') };
  for (const route of ['/api/games', '/api/companions', '/api/companions/rankings', '/api/companions/local_cp_pubg']) {
    expect((await fetch(app.origin + route, { headers })).status, route).toBe(200);
  }
});

it('keeps published posts immutable, allows authors to delete, and deduplicates reports and notifications', async () => {
  const id = await publish(buyer, 'Original');
  const post = posts + '/' + id;
  const attemptedEdit = { content: 'Changed after publication', gameId: null };
  expect((await request(post, player, 'PATCH', attemptedEdit)).status).toBe(405);
  expect((await request(post, buyer, 'PATCH', attemptedEdit)).status).toBe(405);
  expect(await (await request(post, buyer)).json()).toMatchObject({ content: 'Original', gameId: 'pubg' });
  expect((await request(post, player, 'DELETE')).status).toBe(403);
  for (let i = 0; i < 2; i++) {
    expect((await request(post + '/report', player, 'POST', { reason: 'SPAM' })).ok).toBe(true);
    expect((await request(post + '/like', player, 'PUT', { liked: true })).ok).toBe(true);
  }
  const reports = await (await request('/api/moderation/reports', player)).json();
  expect(reports.filter((report: { targetId: string }) => report.targetId === id)).toHaveLength(1);
  const notices = await (await request('/api/community/notifications', buyer)).json();
  expect(notices.filter((notice: { postId: string }) => notice.postId === id)).toHaveLength(1);
  expect((await request('/api/community/notifications/read', player, 'PUT', { id: notices[0].id })).status).toBe(404);
  expect((await request('/api/community/notifications/read', buyer, 'PUT', { id: notices[0].id })).status).toBe(204);
  expect((await (await request('/api/community/notifications', buyer)).json())[0].read).toBe(true);
  const comment = await (await request(post + '/comments', buyer, 'POST', { clientId: randomUUID(), content: 'A comment' })).json();
  const commentId = comment.commentsList[0].id;
  const commentPath = post + '/comments/' + commentId;
  expect((await request(commentPath + '/report', player, 'POST', { reason: 'OTHER' })).status).toBe(201);
  expect((await request(commentPath, player, 'DELETE')).status).toBe(403);
  expect((await request(post + '/comments', player, 'POST', { clientId: randomUUID(), content: 'Visible reply', replyToId: commentId })).status).toBe(201);
  const removed = await request(commentPath, buyer, 'DELETE');
  expect(removed.status).toBe(200);
  // A deleted comment is gone, not replaced by a placeholder; the surviving reply moves to the top level and is the only one counted.
  const afterDelete = await removed.json();
  expect(afterDelete.comments).toBe(1);
  expect(afterDelete.commentsList).toHaveLength(1);
  expect(afterDelete.commentsList[0]).toMatchObject({ content: 'Visible reply', replies: [] });
  expect(afterDelete.commentsList[0]).not.toHaveProperty('deleted');
  expect(afterDelete.commentsList[0]).not.toHaveProperty('replyToUserName');
  expect(JSON.stringify(afterDelete)).not.toContain(commentId);
  for (const viewer of [buyer, player, other]) {
    const detail = await (await request(post, viewer)).json();
    expect(detail.comments).toBe(1);
    expect(detail.commentsList.map((row: { content: string }) => row.content)).toEqual(['Visible reply']);
    const listed = (await (await request(posts, viewer)).json()).find((row: { id: string }) => row.id === id);
    expect(listed.comments).toBe(1);
  }
  // Deleting the reply empties the list and the count together.
  const replyPath = post + '/comments/' + afterDelete.commentsList[0].id;
  expect((await request(replyPath, buyer, 'DELETE')).status).toBe(403);
  expect(await (await request(replyPath, player, 'DELETE')).json()).toMatchObject({ comments: 0, commentsList: [] });
  expect(await (await request(replyPath, player, 'DELETE')).json()).toMatchObject({ comments: 0, commentsList: [] });
  expect((await (await request(posts, other)).json()).find((row: { id: string }) => row.id === id).comments).toBe(0);
  expect((await request(commentPath + '/like', player, 'PUT', { liked: true })).status).toBe(404);
  expect((await request(post, buyer, 'DELETE')).ok).toBe(true);
  expect((await request(post, player)).status).toBe(404);
  expect((await request(post + '/like', player, 'PUT', { liked: true })).status).toBe(404);
});

it('persists mutual follows and bilateral blocks, and leaves prior chats readable', async () => {
  const id = await publish(player, 'Post for followers');
  const otherPost = await publish(other, 'Third account');
  const { policyId } = await (await request('/api/money/policy')).json();
  const packages = await (await request('/api/recharge/packages')).json();
  const recharge = await request('/api/recharge/create', buyer, 'POST', { packageId: packages[0].id, paymentMethod: 'GOOGLE_PAY', policyId });
  expect(recharge.ok).toBe(true);
  expect((await request('/api/recharge/verify', buyer, 'POST', {
    orderId: (await recharge.json()).id, transactionId: 'relationship-balance', receipt: 'sandbox-ok', status: 'SUCCESS',
  })).ok).toBe(true);
  const orderInput = { companionId: 'local_cp_pubg', serviceName: 'PUBG Mobile', quantity: 1, requestId: randomUUID() };
  const order = await request('/api/orders', buyer, 'POST', orderInput);
  expect(order.status).toBe(201);
  const orderId = (await order.json()).id;
  const heldWallet = await (await request('/api/wallet/balance', buyer)).json();
  const chat = await request('/api/conversations', buyer, 'POST', { orderId });
  expect(chat.ok).toBe(true);
  const { id: conversation } = await chat.json();
  expect((await request(relationships, buyer, 'PUT', { userId: playerId, action: 'follow' })).ok).toBe(true);
  const mutual = await request(relationships, player, 'PUT', { userId: buyerId, action: 'follow' });
  expect(mutual.ok).toBe(true);
  expect((await mutual.json()).friends).toContainEqual(expect.objectContaining({ id: buyerId }));
  expect(await (await request('/api/community/people/' + playerId, buyer)).json())
    .toMatchObject({ followers: 1, following: 1 });
  expect((await (await request(posts + '?feed=following',buyer)).json()).map((post: { id: string }) => post.id)).toEqual([id]);
  const comment = await (await request(posts + '/' + otherPost + '/comments', player, 'POST', {clientId: randomUUID(), content: 'Hidden to buyer'})).json();
  const block = await request(relationships, buyer, 'PUT', { userId: playerId, action: 'block' });
  expect(block.ok).toBe(true);
  expect(await block.json()).toMatchObject({ friends: [], blocked: [expect.objectContaining({ id: playerId })] });
  expect((await (await request(relationships, player)).json()).blocked).toEqual([]);
  expect((await request(posts + '/' + id, buyer)).status).toBe(404);
  expect((await request(posts + '/' + id, other)).status).toBe(200);
  expect((await (await request(posts + '/' + otherPost, buyer)).json()).comments).toBe(0);
  expect((await request(posts + '/' + otherPost + '/comments/' + comment.commentsList[0].id + '/like', buyer, 'PUT', { liked: true })).status).toBe(404);
  expect((await request('/api/companions/local_cp_pubg', buyer)).status).toBe(404);
  expect((await request('/api/orders', buyer, 'POST', { companionId: 'local_cp_pubg', serviceName: 'PUBG Mobile', quantity: 1 })).status).toBe(409);
  const existing = await request('/api/orders', buyer, 'POST', orderInput);
  expect(existing.status).toBe(200);
  expect((await existing.json()).id).toBe(orderId);
  expect(await (await request('/api/wallet/balance', buyer)).json()).toEqual(heldWallet);
  const orderAction = (action: string, token: string) => request('/api/orders/' + orderId + '/' + action, token, 'POST');
  expect((await (await orderAction('accept', player)).json()).status).toBe('ACCEPTED');
  expect((await (await orderAction('start', buyer)).json()).status).toBe('ACCEPTED');
  expect((await (await orderAction('start', player)).json()).status).toBe('IN_SERVICE');
  expect((await (await request('/api/community/notifications', player)).json()).some(
    (notice: { kind: string; actor?: unknown }) => notice.kind === 'FOLLOW' && !notice.actor)).toBe(true);
  const history = await (await request('/api/conversations/' + conversation + '/messages', buyer)).json();
  expect(history.conversation.readOnly).toBe(true);
  expect(history.orderEvents.map(({orderId: id, kind}: { orderId: string; kind: string }) => [id, kind])).toEqual([
    [orderId, 'PLACED'], [orderId, 'ACCEPTED'], [orderId, 'STARTED'],
  ]);
  expect((await request('/api/conversations/' + conversation + '/messages', player, 'POST', { content: 'Blocked' })).status).toBe(403);

  const folder = mkdtempSync(join(tmpdir(), 'community-relationships-state-'));
  try {
    const snapshot = join(folder, 'snapshot.json');
    writeFileSync(snapshot, JSON.stringify(app.state()));
    const restored = await isolatedApp({seeded: false, restoreFrom: snapshot});
    try {
      const token = await login('buyer1', restored.origin);
      const state = await (await request(relationships,token,'GET',undefined,restored.origin)).json();
      expect(state.blocked).toContainEqual(expect.objectContaining({ id: playerId }));
      expect(state.friends).toEqual([]);
      expect((await request(posts + '/' + id, token, 'GET', undefined, restored.origin)).status).toBe(404);
    } finally { await restored.stop(); }
  } finally { rmSync(folder, {recursive: true, force: true}); }
}, 25_000);

it('matches profile chat eligibility with the direct conversation target', async () => {
  const profile = async (id: string) => (await request('/api/community/people/' + id, other)).json();
  const open = (target: object) => request('/api/conversations', other, 'POST', target);
  expect(await profile(buyerId)).toMatchObject({ canChat: false });
  expect((await open({ userId: buyerId })).status).toBe(404);
  expect(await profile(playerId)).toMatchObject({ canChat: true, companionId: 'local_cp_pubg' });
  expect((await open({ companionId: 'local_cp_pubg' })).ok).toBe(true);
  await request(relationships, other, 'PUT', { userId: buyerId, action: 'follow' });
  expect(await profile(buyerId)).toMatchObject({ canChat: false });
  await request(relationships, buyer, 'PUT', { userId: 'local_buyer_2', action: 'follow' });
  expect(await profile(buyerId)).toMatchObject({ canChat: true });
  expect((await open({ userId: buyerId })).ok).toBe(true);
  expect(await profile('local_buyer_2')).toMatchObject({ canChat: false });
});

it('lets the blocker report without restoring profile visibility or chat', async () => {
  const report = () => request('/api/moderation/reports', other, 'POST', { targetType: 'USER', targetId: playerId, reason: 'Spam' });
  expect((await request(relationships, other, 'PUT', { userId: playerId, action: 'block' })).ok).toBe(true);
  expect((await report()).status).toBe(201);
  expect((await report()).status).toBe(200);
  expect((await request('/api/community/people/' + playerId, other)).status).toBe(404);
  expect((await request('/api/conversations', other, 'POST', { companionId: 'local_cp_pubg' })).status).toBe(403);
});
