import { afterAll, beforeAll, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_ACCOUNTS, LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

let app: Awaited<ReturnType<typeof isolatedApp>>;
beforeAll(async () => { app = await isolatedApp(); }, 25000);
afterAll(async () => { if (app) await app.stop(); });
const email = LOCAL_SEED_ACCOUNTS.find(a => a.email.startsWith('buyer1@'))!.email;
const buyer2Email = LOCAL_SEED_ACCOUNTS.find(a => a.email.startsWith('buyer2@'))!.email;
const adminEmail = LOCAL_SEED_ACCOUNTS.find(a => a.email.startsWith('admin@'))!.email;
const companionEmail = LOCAL_SEED_ACCOUNTS.find(a => a.email.startsWith('pubg@'))!.email;
const call = (url: string, token?: string, body?: unknown) => fetch(app.origin + url, {
  method: body === undefined ? 'GET' : 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const loginAs = (addr: string) => call('/api/auth/login', undefined, { email: addr, password: LOCAL_SEED_PASSWORD }).then(r => r.json());
const login = () => loginAs(email);
async function mailCode(purpose: string, addr = email) {
  let code = '';
  await expect.poll(() => {
    try {
      const row = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').reverse()
        .find(line => line.includes('auth_email_code') && line.includes(addr) && JSON.parse(line).purpose === purpose && !usedMailRows.has(line));
      code = row ? JSON.parse(row).code : '';
      if (row) usedMailRows.add(row);
    } catch { /* local mail log flush */ }
    return code;
  }).toMatch(/^\d{6}$/);
  return code;
}
const usedMailRows = new Set<string>();

it('returns 409 without partial rollback when requesting deletion after placing an order in the same run', async () => {
  const buyer = await loginAs(buyer2Email);
  const admin = await loginAs(adminEmail);
  const companion = app.state().companions.find((c: { status: string }) => c.status === 'APPROVED');
  expect((await call(`/api/admin/operations/users/${buyer.user.id}/wallet-adjust`, admin.token, {
    coinDelta: 500, reason: 'Live order deletion test',
  })).status).toBe(200);
  // Creating a live order attaches an Object.freeze() moneyPolicy snapshot in memory.
  const orderRes = await call('/api/orders', buyer.token, {
    companionId: companion.id, serviceName: companion.gameName, quantity: 1,
  });
  expect(orderRes.status).toBe(201);
  const order = await orderRes.json();

  expect((await call('/api/account/deletion/code', buyer.token, {})).status).toBe(200);
  const code = await mailCode('delete:' + buyer.user.id, buyer2Email);
  const before = app.state();
  const preview = await (await call('/api/account/deletion', buyer.token)).json();
  expect(preview.blocker).toBe('DELETION_PENDING_ORDER');

  const delRes = await call('/api/account/deletion', buyer.token, {
    code, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0, assetRevision: preview.revision,
  });
  expect(delRes.status).toBe(409);
  expect((await delRes.json()).error.code).toBe('DELETION_PENDING_ORDER');

  // Everything stays completely intact: user, session, wallet, ledger, order.
  const after = app.state();
  expect(after.users.find((u: { id: string }) => u.id === buyer.user.id)).toEqual(
    before.users.find((u: { id: string }) => u.id === buyer.user.id),
  );
  expect(after.wallets[buyer.user.id]).toEqual(before.wallets[buyer.user.id]);
  expect(after.walletTransactions).toEqual(before.walletTransactions);
  expect(after.orders.find((o: { id: string }) => o.id === order.id)).toEqual(
    before.orders.find((o: { id: string }) => o.id === order.id),
  );
  expect((await call('/api/wallet/balance', buyer.token)).status).toBe(200);

  // Clean up the live order so buyer2 is free for subsequent tests.
  expect((await call(`/api/orders/${order.id}/cancel`, buyer.token, {})).status).toBe(200);
}, 30000);

it('allows frozen accounts to verify for deletion-request-only capability while preserving operational bans', async () => {
  const admin = await loginAs(adminEmail);
  const buyer2 = app.state().users.find((u: { email: string }) => u.email === buyer2Email);
  expect((await call(`/api/admin/operations/users/${buyer2.id}/account-status`, admin.token, {
    accountStatus: 'FROZEN', banModules: { POST: true },
  })).status).toBe(200);

  // Password login grants only a deletion-request capability, never a normal session.
  const pwdRestricted = await loginAs(buyer2Email);
  expect(pwdRestricted).toMatchObject({ kind: 'deletion-request', accountStatus: 'FROZEN' });
  expect(pwdRestricted.token).toBeUndefined();
  expect(pwdRestricted.refreshToken).toBeUndefined();
  expect(pwdRestricted.deletionToken).toBeTypeOf('string');

  // Normal APIs reject the request-deletion scope.
  expect((await call('/api/wallet/balance', pwdRestricted.deletionToken)).status).toBe(401);
  expect((await call('/api/auth/session', pwdRestricted.deletionToken)).status).toBe(401);

  // Email-code and welcome-email paths share the exact same restricted issuance rule.
  expect((await call('/api/auth/email-code/send', undefined, { email: buyer2Email })).status).toBe(200);
  const emailLoginCode = await mailCode('login', buyer2Email);
  const welcomeRestricted = await (await call('/api/auth/welcome/email', undefined, { email: buyer2Email, code: emailLoginCode })).json();
  expect(welcomeRestricted).toMatchObject({ kind: 'deletion-request', accountStatus: 'FROZEN' });
  expect(welcomeRestricted.token).toBeUndefined();

  // Frozen user can preview, request email code, and submit deletion using deletionToken.
  const preview = await (await call('/api/account/deletion', pwdRestricted.deletionToken)).json();
  expect(preview.blocker).toBeNull();
  await app.restart(); // clear email code cooldown
  const freshRestricted = await loginAs(buyer2Email);
  expect((await call('/api/account/deletion/code', freshRestricted.deletionToken, {})).status).toBe(200);
  const delCode = await mailCode('delete:' + buyer2.id, buyer2Email);
  expect((await call('/api/account/deletion', freshRestricted.deletionToken, {
    code: delCode, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0, assetRevision: preview.revision,
  })).status).toBe(202);

  // Admin cannot credit pending deletion wallets or resurrect identity via profile/status controls.
  expect((await call(`/api/admin/operations/users/${buyer2.id}/wallet-adjust`, admin.token, { coinDelta: 10, reason: 'blocked' })).status).toBe(409);
  expect((await call(`/api/admin/operations/users/${buyer2.id}/voucher`, admin.token, { coins: 10 })).status).toBe(409);
  expect((await call(`/api/admin/operations/users/${buyer2.id}/account-status`, admin.token, { accountStatus: 'ACTIVE' })).status).toBe(409);
  expect((await call(`/api/admin/operations/users/${buyer2.id}/profile`, admin.token, { username: 'Resurrected' })).status).toBe(409);

  // During cooling, login yields cancellation-only capability; cancellation preserves FROZEN + banModules.
  const pendingLogin = await loginAs(buyer2Email);
  expect(pendingLogin.kind).toBe('deletion');
  expect((await call('/api/account/deletion/cancel', pendingLogin.cancellationToken, {})).status).toBe(200);
  const restored = app.state().users.find((u: { id: string }) => u.id === buyer2.id);
  expect(restored.deletion).toBeUndefined();
  expect(restored.accountStatus).toBe('FROZEN');
  expect(restored.banModules).toEqual({ POST: true });

  // ADMIN cannot request deletion.
  expect((await call('/api/account/deletion', admin.token)).status).toBe(409);
  expect((await call('/api/account/deletion/code', admin.token, {})).status).toBe(409);

  // Restore buyer2 back to ACTIVE for remaining tests.
  expect((await call(`/api/admin/operations/users/${buyer2.id}/account-status`, admin.token, {
    accountStatus: 'ACTIVE', banModules: {},
  })).status).toBe(200);
}, 45000);

it('records store refunds as a standalone ledger entry without moving available balances and retires chargeback', async () => {
  const admin = await loginAs(adminEmail);
  const buyer2 = await loginAs(buyer2Email);
  const policy = await (await call('/api/money/policy')).json();
  const created = await (await call('/api/recharge/create', buyer2.token, {
    packageId: 'usd_10', paymentMethod: 'APPLE_PAY', policyId: policy.policyId,
  })).json();
  expect((await call('/api/recharge/verify', buyer2.token, {
    orderId: created.id, transactionId: 'apple_tx_1', status: 'SUCCESS',
  })).status).toBe(200);

  const walletBefore = structuredClone(app.state().wallets[buyer2.user.id]);
  const diamondsBefore = structuredClone(app.state().diamondWallets[buyer2.user.id] ?? null);

  // Regular user cannot record store refunds.
  expect((await call('/api/admin/finance/store-refunds', buyer2.token, {
    transactionId: 'apple_tx_1', channel: 'APPLE_PAY', eventId: 'evt-apple-1', executed: true,
  })).status).toBe(403);

  // Legacy chargeback endpoint is retired (410) and never deducts balances.
  expect((await call('/api/recharge/chargeback', admin.token, { transactionId: 'apple_tx_1' })).status).toBe(410);
  expect(app.state().wallets[buyer2.user.id]).toEqual(walletBefore);

  // Record already-executed store refund: single ledger entry, balanceEffect NONE, zero balance change.
  const first = await call('/api/admin/finance/store-refunds', admin.token, {
    transactionId: 'apple_tx_1', channel: 'APPLE_PAY', eventId: 'evt-apple-1', executed: true,
  });
  expect(first.status).toBe(201);
  const firstBody = await first.json();
  expect(firstBody).toMatchObject({ status: 'REFUNDED', balanceEffect: 'NONE', alreadyRecorded: false });
  expect(app.state().wallets[buyer2.user.id]).toEqual(walletBefore);
  expect(app.state().diamondWallets[buyer2.user.id] ?? null).toEqual(diamondsBefore);

  // Duplicate and second event for the same order link to the same single ledger entry.
  const dup = await call('/api/admin/finance/store-refunds', admin.token, {
    transactionId: 'apple_tx_1', channel: 'APPLE_PAY', eventId: 'evt-apple-1', executed: true,
  });
  expect(dup.status).toBe(200);
  expect((await dup.json()).ledgerId).toBe(firstBody.ledgerId);
  const secondEvt = await call('/api/admin/finance/store-refunds', admin.token, {
    transactionId: 'apple_tx_1', channel: 'APPLE_PAY', eventId: 'evt-apple-2', executed: true,
  });
  expect(secondEvt.status).toBe(200);
  expect((await secondEvt.json()).ledgerId).toBe(firstBody.ledgerId);
  const refundRows = app.state().walletTransactions.filter((t: { type: string; referenceId: string }) =>
    t.type === 'STORE_REFUND' && t.referenceId === created.id);
  expect(refundRows).toHaveLength(1);
  expect(refundRows[0]).toMatchObject({ amount: -created.coins, balanceEffect: 'NONE', balanceAfter: walletBefore.balance });
}, 30000);

it('queues asset snapshot conflicts for admin review and blocks direct risk-event resolution', async () => {
  await app.restart();
  const admin = await loginAs(adminEmail);
  const buyer2 = await loginAs(buyer2Email);
  const stalePreview = await (await call('/api/account/deletion', buyer2.token)).json();
  expect((await call('/api/account/deletion/code', buyer2.token, {})).status).toBe(200);
  const code = await mailCode('delete:' + buyer2.user.id, buyer2Email);

  // Mutate wallet after preview so revision drifts.
  expect((await call(`/api/admin/operations/users/${buyer2.user.id}/wallet-adjust`, admin.token, {
    coinDelta: 50, reason: 'Trigger conflict test',
  })).status).toBe(200);

  const conflictRes = await call('/api/account/deletion', buyer2.token, {
    code, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0, assetRevision: stalePreview.revision,
  });
  expect(conflictRes.status).toBe(409);
  expect((await conflictRes.json()).error.code).toBe('DELETION_ASSETS_CHANGED');

  const queue = await (await call('/api/admin/account-deletion/conflicts', admin.token)).json();
  const item = queue.items.find((row: { userId: string }) => row.userId === buyer2.user.id);
  expect(item).toMatchObject({ userId: buyer2.user.id, phase: 'REQUEST', reason: 'DELETION_ASSETS_CHANGED' });

  // Direct risk-event resolution is blocked.
  expect((await call(`/api/admin/risk-events/${item.riskEventId}/resolve`, admin.token, {})).status).toBe(409);

  // Concurrency-checked retry resolves request-phase conflict.
  const retry = await call(`/api/admin/account-deletion/conflicts/${buyer2.user.id}/retry`, admin.token, {
    observedRevision: item.observedRevision,
  });
  expect(retry.status).toBe(200);
  const afterQueue = await (await call('/api/admin/account-deletion/conflicts', admin.token)).json();
  expect(afterQueue.items.find((row: { userId: string }) => row.userId === buyer2.user.id)).toBeUndefined();
}, 30000);

it('binds deletion codes, blocks all business tokens and grants only cancellable login proof', async () => {
  await app.restart();
  const session = await login();
  expect((await call('/api/account/deletion', session.token)).status).toBe(200);
  expect((await call('/api/account/deletion/code', session.token, {})).status).toBe(200);
  expect((await call('/api/account/deletion/code', session.token, {})).status).toBe(429);
  const code = await mailCode('delete:' + session.user.id);
  const other = await (await call('/api/auth/login', undefined, { email: 'buyer2@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).json();
  expect((await call('/api/account/deletion', other.token, { code, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0 })).status).toBe(401);
  expect((await call('/api/auth/email-code/login', undefined, { email, code })).status).toBe(401);
  expect((await call('/api/account/deletion', session.token, { code, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0 })).status).toBe(202);
  for (const token of [session.token, session.legacyToken]) {
    expect((await call('/api/auth/session', token)).status).toBeGreaterThanOrEqual(400);
    expect((await call('/api/wallet/balance', token)).status).toBeGreaterThanOrEqual(400);
  }
  expect((await call('/api/auth/refresh', undefined, { refreshToken: session.refreshToken })).status).toBe(401);
  const restricted = await login();
  expect(restricted.kind).toBe('deletion');
  expect(restricted.token).toBeUndefined();
  expect((await call('/api/wallet/balance', restricted.cancellationToken)).status).toBe(401);
  expect((await call('/api/account/deletion/cancel', session.token, {})).status).toBe(401);
  expect((await call('/api/auth/email-code/send', undefined, { email })).status).toBe(200);
  const loginCode = await mailCode('login');
  const welcome = await (await call('/api/auth/welcome/email', undefined, { email, code: loginCode })).json();
  expect(welcome).toMatchObject({ kind: 'deletion' });
  expect(welcome.token).toBeUndefined();
  expect((await call('/api/account/deletion/cancel', restricted.cancellationToken, {})).status).toBe(200);
  expect((await call('/api/account/deletion/cancel', restricted.cancellationToken, {})).status).toBe(409);
  expect((await call('/api/auth/session', session.token)).status).toBe(401);
  const fresh = await login();
  expect((await call('/api/wallet/balance', fresh.token)).status).toBe(200);
  expect((await call('/api/account/deletion', fresh.token, { code, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0 })).status).toBe(401);
}, 30000);

it('executes due requests after restart, forfeits unwithdrawn diamonds, redacts own posts/comments/reviews, and releases email', async () => {
  await app.restart();
  const session = await login();
  const peer = await loginAs(companionEmail);
  const admin = await loginAs(adminEmail);
  const companion = app.state().companions.find((c: { userId: string }) => c.userId === peer.user.id);

  // Give buyer1 unwithdrawn diamonds, a community post with a peer comment, and an approved review.
  expect((await call(`/api/admin/operations/users/${session.user.id}/wallet-adjust`, admin.token, {
    diamondDelta: 120, reason: 'Diamond forfeiture fixture',
  })).status).toBe(200);

  const form = new FormData();
  form.set('metadata', JSON.stringify({ clientId: randomUUID(), content: 'Buyer1 secret post body', gameId: null }));
  const postRes = await fetch(app.origin + '/api/community/posts', {
    method: 'POST', headers: { Authorization: 'Bearer ' + session.token }, body: form,
  });
  expect(postRes.status).toBe(201);
  const post = await postRes.json();
  expect((await call(`/api/community/posts/${post.id}/comments`, peer.token, {
    clientId: randomUUID(), content: 'Peer comment stays intact',
  })).status).toBe(201);
  expect((await call(`/api/community/posts/${post.id}/comments`, session.token, {
    clientId: randomUUID(), content: 'Buyer1 secret comment body',
  })).status).toBe(201);

  // Add a completed order + review authored by buyer1.
  const orderId = 'ord_review_' + randomUUID();
  const reviewId = 'rev_' + randomUUID();
  await app.restart({}, () => {
    const fixture = app.state();
    fixture.orders.push({
      id: orderId, userId: session.user.id, companionId: companion.id, serviceName: companion.gameName,
      quantity: 1, unitPrice: 10, totalPrice: 10, status: 'COMPLETED', settlementDone: true, fundingStatus: 'SPENT', createdAt: 1,
    });
    fixture.reviews.unshift({
      id: reviewId, orderId, userId: session.user.id, companionId: companion.id, rating: 5,
      content: 'Buyer1 secret review body', status: 'APPROVED', createdAt: 2, updatedAt: 2,
    });
    writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(fixture));
  });

  const preview = await (await call('/api/account/deletion', session.token)).json();
  expect(preview.diamonds).toBe(120);
  expect((await call('/api/account/deletion/code', session.token, {})).status).toBe(200);
  const code = await mailCode('delete:' + session.user.id);
  expect((await call('/api/account/deletion', session.token, {
    code, confirmCoins: true, abandonDiamonds: true, diamondBalance: 120, assetRevision: preview.revision,
  })).status).toBe(202);
  const state = app.state();
  await app.restart({}, () => {
    const fixture = app.state();
    fixture.users.find((u: { id: string }) => u.id === session.user.id).deletion.executeAfter = Date.now() - 1;
    writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(fixture));
  });

  const tombstone = app.state().users.find((u: { id: string }) => u.id === session.user.id);
  expect(tombstone.deletion.anonymizedAt).toBeTypeOf('number');
  expect(tombstone.email).not.toBe(email);
  expect(tombstone.passwordHash).toBe('');
  expect(app.state().diamondWallets[session.user.id].balance).toBe(0);
  expect(app.state().walletTransactions.some((t: { userId: string; type: string; currency: string; amount: number }) =>
    t.userId === session.user.id && t.type === 'ACCOUNT_FORFEIT' && t.currency === 'DIAMOND' && t.amount === -120)).toBe(true);

  // Community post, own comment, and review return accountDeleted marker and zero original body; peer comment stays!
  const detail = await (await call(`/api/community/posts/${post.id}`, peer.token)).json();
  expect(detail).toMatchObject({ id: post.id, content: '', accountDeleted: true, images: [] });
  expect(detail.commentsList.find((c: { content: string }) => c.content === 'Peer comment stays intact')).toBeTruthy();
  expect(detail.commentsList.find((c: { accountDeleted?: boolean }) => c.accountDeleted)).toMatchObject({ content: '', accountDeleted: true });
  expect(JSON.stringify(detail)).not.toContain('Buyer1 secret');

  const companionDetail = await (await call(`/api/companions/${companion.id}`, peer.token)).json();
  const redactedReview = companionDetail.reviews.find((r: { id: string }) => r.id === reviewId);
  expect(redactedReview).toMatchObject({ id: reviewId, rating: 5, content: '', accountDeleted: true });
  expect(JSON.stringify(companionDetail)).not.toContain('Buyer1 secret review body');

  expect((await login()).token).toBeUndefined();
  expect((await call('/api/auth/register', undefined, { username: 'Fresh Player', email, password: 'FreshPassword123!' })).status).toBe(201);
  expect(app.state().users.find((u: { email: string }) => u.email === email).id).not.toBe(session.user.id);
  const oldEntries = state.walletTransactions.filter((t: { userId: string }) => t.userId === session.user.id);
  for (const entry of oldEntries) expect(app.state().walletTransactions.find((t: { id: string }) => t.id === entry.id)).toEqual(entry);
}, 60000);
