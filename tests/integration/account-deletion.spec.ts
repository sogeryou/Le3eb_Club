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

it('records store refunds as a standalone ledger entry without moving available balances and blocks chargeback during deletion', async () => {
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

  // Record already-executed store refund: single ledger entry, balanceEffect NONE, zero balance change.
  const first = await call('/api/admin/finance/store-refunds', admin.token, {
    transactionId: 'apple_tx_1', channel: 'APPLE_PAY', eventId: 'evt-apple-1', executed: true,
  });
  expect(first.status).toBe(201);
  const firstBody = await first.json();
  expect(firstBody).toMatchObject({ status: 'REFUNDED', balanceEffect: 'NONE', alreadyRecorded: false });
  expect(app.state().wallets[buyer2.user.id]).toEqual(walletBefore);
  expect(app.state().diamondWallets[buyer2.user.id] ?? null).toEqual(diamondsBefore);

  // Once marked REFUNDED by store refund, chargeback cannot double-refund the order or mutate balances.
  expect((await call('/api/recharge/chargeback', admin.token, { transactionId: 'apple_tx_1' })).status).toBe(404);
  expect(app.state().wallets[buyer2.user.id]).toEqual(walletBefore);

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

it('enforces mutual exclusion between region changes and account deletion and filters deleted shells from region review queue', async () => {
  await app.restart();
  const admin = await loginAs(adminEmail);
  const buyer2 = await loginAs(buyer2Email);

  // 1. Pending region change request blocks account deletion preview and submission.
  const regionMe = await (await call('/api/regions/me', buyer2.token)).json();
  const target = regionMe.region === 'tr' ? 'en' : 'tr';
  const regionReq = await call('/api/regions/change-requests', buyer2.token, {
    target, reason: 'Testing region/deletion mutual exclusion', waiveDiamonds: true,
    acknowledgedAssetLoss: true, expectedRevision: regionMe.assets.revision,
  });
  expect(regionReq.status).toBe(201);
  const createdReq = await regionReq.json();

  const blockedPreview = await (await call('/api/account/deletion', buyer2.token)).json();
  expect(blockedPreview.blocker).toBe('DELETION_PENDING_REGION_CHANGE');
  expect((await call('/api/account/deletion/code', buyer2.token, {})).status).toBe(200);
  const code = await mailCode('delete:' + buyer2.user.id, buyer2Email);
  const blockedDelete = await call('/api/account/deletion', buyer2.token, {
    code, confirmCoins: true, abandonDiamonds: true, diamondBalance: blockedPreview.diamonds, assetRevision: blockedPreview.revision,
  });
  expect(blockedDelete.status).toBe(409);
  expect((await blockedDelete.json()).error.code).toBe('DELETION_PENDING_REGION_CHANGE');

  // Reject the region change request so deletion can proceed.
  const rejectRes = await call(`/api/admin/regions/change-requests/${createdReq.id}/decision`, admin.token, {
    decision: 'REJECT', reason: 'Clearing pending request for deletion test', expectedRevision: regionMe.assets.revision,
  });
  expect(rejectRes.status).toBe(200);

  // 2. Active deletion request blocks region change approval, placement, chargeback, and hides user from region review queue.
  const clearPreview = await (await call('/api/account/deletion', buyer2.token)).json();
  expect(clearPreview.blocker).toBeNull();
  const delCode = await (async () => {
    await app.restart();
    const freshBuyer2 = await loginAs(buyer2Email);
    expect((await call('/api/account/deletion/code', freshBuyer2.token, {})).status).toBe(200);
    return { token: freshBuyer2.token, code: await mailCode('delete:' + buyer2.user.id, buyer2Email) };
  })();
  const freshPreview = await (await call('/api/account/deletion', delCode.token)).json();
  expect((await call('/api/account/deletion', delCode.token, {
    code: delCode.code, confirmCoins: true, abandonDiamonds: true, diamondBalance: freshPreview.diamonds, assetRevision: freshPreview.revision,
  })).status).toBe(202);

  // Flag the pending-deletion user as needing review in storage to verify review-queue shell filtering and placement guard.
  await app.restart({}, () => {
    const fixture = app.state();
    const targetUser = fixture.users.find((u: { id: string }) => u.id === buyer2.user.id);
    targetUser.regionReviewRequired = true;
    delete targetUser.region;
    fixture.regionRequests.push({
      id: 'rr_stale_during_deletion', userId: buyer2.user.id, from: null, target: 'en', reason: 'Stale',
      waiveDiamonds: true, acknowledgedAssetLoss: true,
      snapshot: { purchasedCoins: 0, giftedCoins: 0, diamonds: 0, activeOrders: [], unsettledOrders: [], pendingWithdrawals: [], pendingRecharges: [], revision: 'a'.repeat(64) },
      status: 'PENDING', createdAt: Date.now(), expiresAt: Date.now() + 86400000,
    });
    writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(fixture));
  });
  const adminAfter = await loginAs(adminEmail);
  const reviewQueue = await (await call('/api/admin/regions/review-queue', adminAfter.token)).json();
  expect(reviewQueue.items.some((u: { id: string }) => u.id === buyer2.user.id)).toBe(false);

  const placementBlocked = await call(`/api/admin/regions/users/${buyer2.user.id}/placement`, adminAfter.token, {
    region: 'en', reason: 'Should be blocked while deleting',
  });
  expect(placementBlocked.status).toBe(409);
  expect((await placementBlocked.json()).error.code).toBe('REGION_DELETION_PENDING');

  const approveBlocked = await call('/api/admin/regions/change-requests/rr_stale_during_deletion/decision', adminAfter.token, {
    decision: 'APPROVE', reason: 'Should be blocked while deleting', expectedRevision: 'a'.repeat(64),
  });
  expect(approveBlocked.status).toBe(409);
  expect((await approveBlocked.json()).error.code).toBe('REGION_DELETION_PENDING');

  // Restore buyer2 cleanly so subsequent tests have an active buyer2 in its original region.
  const delLogin = await loginAs(buyer2Email);
  expect((await call('/api/account/deletion/cancel', delLogin.cancellationToken, {})).status).toBe(200);
  await app.restart({}, () => {
    const fixture = app.state();
    const targetUser = fixture.users.find((u: { id: string }) => u.id === buyer2.user.id);
    targetUser.region = regionMe.region;
    targetUser.regionReviewRequired = false;
    fixture.regionRequests = fixture.regionRequests.filter((r: { id: string }) => r.id !== 'rr_stale_during_deletion');
    writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(fixture));
  });
}, 60000);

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

  // Posts and comments of deleted accounts are not shown anywhere and leave no placeholder.
  expect((await call(`/api/community/posts/${post.id}`, peer.token)).status).toBe(404);
  const feed = await (await call('/api/community/posts', peer.token)).json();
  expect(feed.some((p: { id: string }) => p.id === post.id)).toBe(false);
  expect(JSON.stringify(feed)).not.toContain('Buyer1 secret');

  // On a live post, the deleted account's comment is dropped and not counted; the peer's comment stays.
  const peerPostId = post.id + '_peer';
  await app.restart({}, () => {
    const fixture = app.state();
    const stored = fixture.communityPosts.find((p: { id: string }) => p.id === post.id);
    fixture.communityPosts.unshift({
      ...stored, id: peerPostId, userId: peer.user.id, content: 'Peer post stays', accountDeletedAt: undefined, images: [], imageMimes: [],
    });
    writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(fixture));
  });
  const peerPost = await (await call(`/api/community/posts/${peerPostId}`, peer.token)).json();
  expect(peerPost.commentsList.map((c: { content: string }) => c.content)).toEqual(['Peer comment stays intact']);
  expect(peerPost.comments).toBe(1);
  expect(JSON.stringify(peerPost)).not.toContain('Buyer1 secret');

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
