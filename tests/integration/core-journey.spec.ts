import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_ACCOUNTS, LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

describe.sequential('card 7: isolated core journey', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  let admin: string, buyer: string, player: string, third: string, orderId: string;
  const call = async (method: string, path: string, token?: string, data?: object) => {
    const response = await fetch(app.origin + path, {
      method, headers: { 'Content-Type': 'application/json', 'Accept-Language': 'ar', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    return { status: response.status, body: await response.json() };
  };
  const login = async (email: string) => {
    const result = await call('POST', '/api/auth/login', undefined, { email, password: LOCAL_SEED_PASSWORD });
    expect(result.status).toBe(200);
    return result.body.token as string;
  };
  const balance = async () => (await call('GET', '/api/wallet/balance', buyer)).body.balance;
  const history = async () => (await call('GET', '/api/wallet/transactions', buyer)).body as Array<{
    referenceId?: string; type: string; amount: number;
  }>;
  const orderHistory = async (id: string) => (await history()).filter(entry => entry.referenceId === id);
  beforeAll(async () => {
    app = await isolatedApp();
    admin = await login('admin@local.le3eb.invalid');
    buyer = await login('buyer1@local.le3eb.invalid');
    player = await login('pubg@local.le3eb.invalid');
    third = await login('buyer2@local.le3eb.invalid');
  }, 30_000);
  afterAll(async () => { if (app) await app.stop(); }, 10_000);

  it('logs in all six labeled seed accounts and lists the three local companions', async () => {
    for (const account of LOCAL_SEED_ACCOUNTS) expect(await login(account.email)).toBeTruthy();
    const listed = (await call('GET', '/api/companions')).body;
    expect(listed).toHaveLength(3);
    expect(listed.every((row: { displayName: string }) => row.displayName.startsWith('[LOCAL]'))).toBe(true);
  });

  it('keeps admin reports behind the admin and risk permissions', async () => {
    const base = '/api/admin/reports';
    expect((await call('GET', base + '/overview')).status).toBe(401);
    expect((await call('GET', base + '/overview', buyer)).status).toBe(403);
    const overview = await call('GET', base + '/overview', admin);
    expect(overview.status).toBe(200);
    expect(overview.body).toMatchObject({ completedOrderCount: 0, totalRechargeUsd: 0 });

    for (const report of ['orders', 'recharges', 'withdrawals']) {
      const result = await call('GET', base + '/' + report + '?pageSize=1', admin);
      expect(result.status).toBe(200);
      expect(result.body).toMatchObject({ pageSize: 1, mode: 'page', items: [] });
    }
    const companions = await call('GET', base + '/companions', admin);
    expect(companions.status).toBe(200);
    expect(companions.body.items).toHaveLength(3);
    expect((await call('GET', base + '/recharge-risk', admin)).status).toBe(200);
    expect((await call('GET', base + '/recharge-risk', buyer)).status).toBe(403);
  });

  it('registers and authenticates a real user; wrong password is rejected', async () => {
    const data = { email: 'registered@local.le3eb.invalid', username: 'Regression account', password: 'Local-Registration-Only!' };
    expect((await call('POST', '/api/auth/register', undefined, data)).status).toBe(201);
    expect((await call('POST', '/api/auth/login', undefined, data)).status).toBe(200);
    expect((await call('POST', '/api/auth/login', undefined, { ...data, password: 'incorrect-password' })).status).toBe(401);
  });

  it('credits exactly the configured sandbox amount and never credits twice', async () => {
    expect(await balance()).toBe(0);
    const policy = (await call('GET', '/api/money/policy')).body;
    const packages = (await call('GET', '/api/recharge/packages')).body;
    const pkg = packages.find((p: { amount: number }) => p.amount === 1);
    const created = await call('POST', '/api/recharge/create', buyer, { packageId: pkg.id, paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    expect(created.status).toBe(200);
    const input = { orderId: created.body.id, transactionId: 'local-regression-payment', receipt: 'sandbox-ok', status: 'SUCCESS' };
    const verified = await call('POST', '/api/recharge/verify', buyer, input);
    expect(verified.body).toMatchObject({ status: 'SUCCESS', coins: pkg.coins });
    expect(await balance()).toBe(pkg.coins);
    expect((await call('POST', '/api/recharge/verify', buyer, input)).body.alreadyProcessed).toBe(true);
    expect(await balance()).toBe(pkg.coins);
  });

  it('rejects state skipping and settles matching buyer coins / companion diamonds exactly once', async () => {
    const created = await call('POST', '/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 3 });
    expect(created.status).toBe(201);
    orderId = created.body.id;
    expect(created.body).toMatchObject({ status: 'CREATED', totalPrice: 21, settlementDiamonds: 21 });
    expect(await orderHistory(orderId)).toEqual([]);
    expect((await call('POST', `/api/orders/${orderId}/complete`, buyer)).status).toBe(409);
    expect((await call('GET', '/api/wallet/balance', buyer)).body, 'buyer charge must equal the order total').toMatchObject({ balance: 79, frozenCoins: 21 });
    const orderAction = (action: string, token: string, data?: object) => call('POST', `/api/orders/${orderId}/${action}`, token, data);
    const accepted = await orderAction('accept', player);
    expect(accepted.body.status).toBe('ACCEPTED');
    expect(accepted.body.startBy - accepted.body.acceptedAt).toBe(15 * 60_000);
    expect((await orderAction('start', third)).status).toBe(403);
    const first = await orderAction('start', player, { role: 'buyer' });
    expect(first.body).toMatchObject({ status: 'ACCEPTED', companionStartConfirmedAt: expect.any(Number) });
    expect(first.body.buyerStartConfirmedAt).toBeUndefined();
    expect(first.body.startedAt).toBeUndefined();
    expect((await orderAction('start', player)).body).toEqual({ ...first.body, serverTime: expect.any(Number) });
    expect((await orderAction('complete', buyer)).status).toBe(409);
    const started = await orderAction('start', buyer);
    expect(started.body).toMatchObject({ status: 'IN_SERVICE', buyerStartConfirmedAt: expect.any(Number), companionStartConfirmedAt: first.body.companionStartConfirmedAt });
    expect(started.body.startedAt).toBe(started.body.buyerStartConfirmedAt);
    expect((await orderAction('cancel', buyer)).status).toBe(409);
    expect((await orderAction('start', buyer)).body).toEqual({ ...started.body, serverTime: expect.any(Number) });
    expect((await orderAction('complete', player)).status).toBe(403);
    expect((await orderAction('complete', buyer)).body.status).toBe('COMPLETED');
    expect(await orderHistory(orderId)).toEqual([expect.objectContaining({ type: 'ORDER_PAY', amount: -21 })]);
    expect(await history()).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'RECHARGE' })]));
    // Mutation proof deliberately changes the isolated server's charge to +1; this assertion must fail.
    expect((await call('GET', '/api/wallet/balance', buyer)).body).toMatchObject({ balance: 79, frozenCoins: 0 });
    const detail = (await call('GET', '/api/admin/operations/users/local_player_pubg', admin)).body;
    expect(detail.diamondWallet.balance).toBe(21);
    expect((await call('POST', `/api/orders/${orderId}/complete`, buyer)).status).toBe(409);
    expect((await orderAction('dispute', buyer, { reason: 'Late report' })).status).toBe(409);
    expect(await balance()).toBe(79);
    expect((await call('GET', '/api/admin/operations/users/local_player_pubg', admin)).body.diamondWallet.balance).toBe(21);
  });

  it('shows the settled order only to its own player', async () => {
    const path = '/api/player/me/work-stats';
    expect((await call('GET', path)).status).toBe(401);
    expect((await call('GET', path, buyer)).status).toBe(403);
    const result = await call('GET', path + '?userId=other', player);
    expect(result.status).toBe(200);
    expect(result.body.days).toHaveLength(30);
    expect(result.body.days.at(-1)).toMatchObject({ completed: 1, diamonds: 21 });
    const other = await login('fc@local.le3eb.invalid');
    const second = await call('GET', path + '?userId=local_player_pubg', other);
    expect(second.body.days.at(-1)).toMatchObject({ completed: 0, diamonds: 0 });
  });

  it('lets the buyer confirm first and sends a reported start issue to review with the hold intact', async () => {
    const draft = { companionId: 'local_cp_pubg', quantity: 1 };
    const created = await call('POST', '/api/orders', buyer, draft);
    const path = `/api/orders/${created.body.id}`;
    expect((await call('POST', `${path}/accept`, player)).status).toBe(200);
    const first = await call('POST', `${path}/start`, buyer);
    expect(first.body).toMatchObject({ status: 'ACCEPTED', buyerStartConfirmedAt: expect.any(Number) });
    expect(first.body.companionStartConfirmedAt).toBeUndefined();
    expect((await call('POST', `${path}/report-start-issue`, third, { reason: 'Test issue' })).status).toBe(403);
    expect((await call('POST', `${path}/report-start-issue`, player, { reason: '  ' })).status).toBe(400);
    const report = await call('POST', `${path}/report-start-issue`, player, { reason: 'Could not join the session' });
    expect(report.body).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD', startException: { reportedBy: 'companion', reason: 'Could not join the session' } });
    expect((await call('POST', `${path}/start`, player)).status).toBe(409);
    expect((await call('POST', `${path}/report-start-issue`, player, { reason: 'Could not join the session' })).body).toEqual(report.body);
    expect(app.state().riskEvents.filter((event: { relatedEntityId: string }) => event.relatedEntityId === created.body.id)).toHaveLength(1);
    expect((await call('GET', '/api/wallet/balance', buyer)).body).toMatchObject({ balance: 72, frozenCoins: 7 });
    const cancelled = await call('POST', `/api/admin/orders/${created.body.id}/action`, admin, { action: 'FORCE_CANCEL' });
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', fundingStatus: 'RELEASED' });
    expect(app.state().riskEvents.find((event: { relatedEntityId: string }) => event.relatedEntityId === created.body.id)?.status).toBe('RESOLVED');
    expect(await balance()).toBe(79);
  });

  it('freezes once, rejects insufficient available coins and releases on cancellation or rejection', async () => {
    const order = { companionId: 'local_cp_pubg', quantity: 10, requestId: 'reserved-order-retry' };
    const first = await call('POST', '/api/orders', buyer, order);
    expect(first.status).toBe(201);
    const replay = await call('POST', '/api/orders', buyer, order);
    expect(replay.body.id).toBe(first.body.id);
    expect((await call('GET', '/api/wallet/balance', buyer)).body).toMatchObject({ balance: 9, frozenCoins: 70 });
    const tooMuch = await call('POST', '/api/orders', buyer, { ...order, companionId: 'local_cp_fc', quantity: 2, requestId: 'another-order' });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.error.details.shortfallCoins).toBe(5);
    const cancel = await call('POST', `/api/orders/${first.body.id}/cancel`, buyer);
    expect(cancel.body).toMatchObject({ status: 'CANCELLED', fundingStatus: 'RELEASED' });
    expect((await call('POST', `/api/orders/${first.body.id}/cancel`, buyer)).status).toBe(409);
    expect((await call('GET', '/api/wallet/balance', buyer)).body).toMatchObject({ balance: 79, frozenCoins: 0 });

    const next = await call('POST', '/api/orders', buyer, { ...order, requestId: 'companion-rejection' });
    expect(next.status).toBe(201);
    const rejection = await call('POST', `/api/orders/${next.body.id}/reject`, player);
    expect(rejection.body).toMatchObject({ status: 'CANCELLED', fundingStatus: 'RELEASED', cancellationReason: 'REJECTED' });
    expect(await orderHistory(first.body.id)).toEqual([]);
    expect(await orderHistory(next.body.id)).toEqual([]);
    expect(app.state().walletTransactions.filter(entry => entry.referenceId === first.body.id).map(entry => entry.type))
      .toEqual(['ORDER_RELEASE', 'ORDER_HOLD']);
    expect((await call('GET', '/api/wallet/balance', buyer)).body).toMatchObject({ balance: 79, frozenCoins: 0 });
  });

  it('publishes the buyer review and rejects a duplicate or another author', async () => {
    const review = { orderId, rating: 5, content: 'Verified local regression review' };
    expect((await call('POST', '/api/reviews', third, review)).status).toBe(403);
    expect((await call('POST', '/api/reviews', buyer, { ...review, content: 'x'.repeat(501) })).status).toBe(400);
    expect((await call('POST', '/api/reviews', buyer, { ...review, content: ' '.repeat(4) })).status).toBe(400);
    for (const rating of [undefined, null, false, true, '5', 0, -1, 1.5, 6, [3], {}]) {
      expect(await call('POST', '/api/reviews', buyer, { ...review, rating })).toMatchObject({
        status: 400, body: { error: { code: 'REVIEW_RATING_INVALID' } },
      });
    }
    expect((await call('POST', '/api/reviews', buyer, review)).status).toBe(201);
    expect((await call('POST', '/api/reviews', buyer, review)).status).toBe(409);
    const detail = (await call('GET', '/api/companions/local_cp_pubg')).body;
    expect(detail.reviews).toEqual(expect.arrayContaining([expect.objectContaining({ rating: 5, content: review.content })]));
  });

  it('requires admin review, shows rejection reasons and protects the approved profile', async () => {
    const profile = { gameName: 'Valorant', intro: 'A local review application', hourlyRate: 7 };
    const first = await call('POST', '/api/companions/apply', third, profile);
    expect(first.body.status).toBe('PENDING_REVIEW');
    const id = first.body.id;
    const reviewPath = `/api/admin/companions/${id}/review`;
    expect((await call('POST', reviewPath, third, { action: 'APPROVE' })).status).toBe(403);
    expect((await call('POST', reviewPath, admin, { action: 'REJECT' })).status).toBe(400);
    expect((await call('POST', reviewPath, admin, { action: 'REJECT', reason: 'Add service details' })).status).toBe(200);
    expect((await call('GET', '/api/companions/me', third)).body.rejectionReason).toBe('Add service details');
    expect((await call('POST', '/api/companions/apply', third, { ...profile, intro: 'Revised details' })).body.status).toBe('PENDING_REVIEW');
    expect((await call('POST', reviewPath, admin, { action: 'APPROVE' })).body.status).toBe('APPROVED');
    expect((await call('POST', '/api/companions/apply', third, { ...profile, intro: 'Changed after approval' })).body.error.code).toBe('PLAYER_APPLICATION_REQUIRED');
    expect((await call('GET', `/api/companions/${id}`)).body).toMatchObject({ intro: 'Revised details', availability: 'OFFLINE' });
    expect((await call('POST', '/api/orders', buyer, { companionId: id, quantity: 1 })).status).toBe(409);
  });

  it('reuses direct chat and denies third-account read/write/read-receipt access', async () => {
    const inbox = await call('GET', '/api/conversations', player);
    const orderChat = inbox.body.find((row: { peer: { id: string } }) => row.peer.id === 'local_buyer_1');
    expect(orderChat).toBeDefined();
    const history = await call('GET', `/api/conversations/${orderChat.id}/messages`, player);
    expect(history.body.orders).toEqual(expect.arrayContaining([expect.objectContaining({ id: orderId, totalPrice: 21 })]));
    const conversation = await call('POST', '/api/conversations', buyer, { companionId: 'local_cp_pubg' });
    expect(conversation.status).toBe(200);
    expect(conversation.body.id).toBe(orderChat.id);
    const id = conversation.body.id;
    const messagesPath = `/api/conversations/${id}/messages`;
    const text = { content: 'Local regression chat' };
    expect((await call('POST', messagesPath, buyer, text)).status).toBe(201);
    expect((await call('GET', messagesPath, player)).body.messages).toEqual(expect.arrayContaining([expect.objectContaining(text)]));
    expect((await call('GET', messagesPath, third)).status).toBe(403);
    expect((await call('POST', messagesPath, third, text)).status).toBe(403);
    expect((await call('POST', `/api/conversations/${id}/read`, third, { through: 1 })).status).toBe(403);
    expect((await call('POST', '/api/conversations', player, { orderId })).body.id).toBe(id);
  });

  async function startTestOrder() {
    const created = await call('POST', '/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
    expect(created.status).toBe(201);
    const path = `/api/orders/${created.body.id}`;
    for (const [action, actor] of [['accept', player], ['start', buyer], ['start', player]]) {
      expect((await call('POST', `${path}/${action}`, actor)).status).toBe(200);
    }
    return path;
  }

  const screenshot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM4sAAAAASUVORK5CYII=', 'base64');
  const submitProof = (path: string, actor: string, body = screenshot) => fetch(app.origin + `${path}/submit-completion`, {
    method: 'POST', headers: { Authorization: `Bearer ${actor}`, 'Content-Type': 'image/png' }, body,
  });

  it('lets either participant cancel before both confirm and releases coins once', async () => {
    const available = await balance();
    for (const actor of [buyer, player]) {
      const { body: order } = await call('POST', '/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
      const path = `/api/orders/${order.id}`;
      expect((await call('POST', `${path}/cancel`, player)).status).toBe(403);
      const inbox = await call('GET', '/api/conversations', player);
      expect(inbox.body.find((row: { peer: { id: string } }) => row.peer.id === 'local_buyer_1'))
        .toMatchObject({ orderStatus: 'CREATED', hasNewOrder: true });
      expect((await call('POST', `${path}/accept`, player)).status).toBe(200);
      expect((await call('POST', `${path}/start`, actor)).body.status).toBe('ACCEPTED');
      expect((await call('POST', `${path}/cancel`, third)).status).toBe(403);
      expect((await call('POST', `${path}/cancel`, actor)).body).toMatchObject({ status: 'CANCELLED', fundingStatus: 'RELEASED' });
      expect((await call('POST', `${path}/cancel`, buyer)).status).toBe(409);
      expect(await balance()).toBe(available);
    }
  });

  it('keeps a photographed completion held until the buyer confirms the current screenshot', async () => {
    const path = await startTestOrder();
    expect((await submitProof(path, buyer)).status).toBe(403);
    expect((await submitProof(path, player, Buffer.from('not an image'))).status).toBe(400);
    const response = await submitProof(path, player);
    expect(response.status).toBe(200);
    const submitted = await response.json();
    expect(submitted).toMatchObject({ status: 'AWAITING_COMPLETION', fundingStatus: 'HELD', completionProof: { id: expect.any(String) } });
    const proofPath = `${path}/completion-proof`;
    expect((await fetch(app.origin + proofPath, { headers: { Authorization: `Bearer ${third}` } })).status).toBe(403);
    const proof = await fetch(app.origin + proofPath, { headers: { Authorization: `Bearer ${buyer}` } });
    expect(proof.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await proof.arrayBuffer())).toEqual(screenshot);
    expect((await fetch(app.origin + `/api/admin${proofPath.slice(4)}`, { headers: { Authorization: `Bearer ${buyer}` } })).status).toBe(403);
    const adminProof = await fetch(app.origin + `/api/admin${proofPath.slice(4)}`, { headers: { Authorization: `Bearer ${admin}` } });
    expect(Buffer.from(await adminProof.arrayBuffer())).toEqual(screenshot);
    expect((await call('POST', `${path}/complete`, buyer)).status).toBe(409);
    expect((await call('POST', `${path}/complete`, buyer, { proofId: submitted.completionProof.id })).body).toMatchObject({ status: 'COMPLETED', fundingStatus: 'SPENT' });
  });

  it('locks disputes for operations and returns a stopped service only once', async () => {
    const path = await startTestOrder();
    expect((await call('POST', `${path}/dispute`, buyer, { reason: 'Before proof' })).status).toBe(400);
    expect((await submitProof(path, player)).ok).toBe(true);
    expect((await call('POST', `${path}/dispute`, player, { reason: 'Wrong role' })).status).toBe(403);
    const sendDispute = (reason: string, media?: Uint8Array<ArrayBuffer>, type = 'video/mp4') => {
      const evidence = new FormData();
      evidence.set('reason', reason);
      if (media) evidence.append('attachments', new Blob([media], { type }), 'match.mp4');
      return fetch(app.origin + `${path}/dispute`, { method: 'POST', headers: { Authorization: `Bearer ${buyer}` }, body: evidence });
    };
    expect((await call('POST', `${path}/dispute`, buyer, { reason: 'Missing evidence' })).status).toBe(400);
    expect((await sendDispute('Missing evidence')).status).toBe(400);
    const video = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');
    expect((await sendDispute('', new Uint8Array(video))).status).toBe(400);
    expect((await sendDispute('Wrong file type', new Uint8Array(screenshot))).status).toBe(400);

    const evidence = new FormData();
    evidence.set('reason', 'The game was not completed');
    evidence.append('attachments', new Blob([new Uint8Array(screenshot)], { type: 'image/png' }), 'match.png');
    const clip = new Uint8Array(16 * 1024 * 1024);
    clip.set(video);
    evidence.append('attachments', new Blob([clip], { type: 'video/mp4' }), 'match.mp4');
    const response = await fetch(app.origin + `${path}/dispute`, { method: 'POST', headers: { Authorization: `Bearer ${buyer}` }, body: evidence });
    expect(response.status).toBe(200);
    const disputed = await response.json();
    expect(disputed).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD', disputeAttachments: [
      { name: 'match.png', mime: 'image/png', id: expect.any(String) },
      { name: 'match.mp4', mime: 'video/mp4', id: expect.any(String) },
    ] });
    const attachment = `${path}/dispute-attachments/${disputed.disputeAttachments[1].id}`;
    expect((await fetch(app.origin + attachment, { headers: { Authorization: `Bearer ${third}` } })).status).toBe(403);
    const downloaded = await fetch(app.origin + `/api/admin${attachment.slice(4)}`, { headers: { Authorization: `Bearer ${admin}` } });
    expect(downloaded.headers.get('Content-Type')).toBe('video/mp4');
    const downloadedClip = Buffer.from(await downloaded.arrayBuffer());
    expect(downloadedClip.length).toBe(clip.length);
    expect(downloadedClip.subarray(0, video.length)).toEqual(video);
    expect((await call('POST', `${path}/complete`, buyer)).status).toBe(409);
    expect((await call('POST', `${path}/abort`, player)).status).toBe(409);
    const id = path.split('/').at(-1)!;
    expect(await orderHistory(id)).toEqual([]);
    expect(app.state().riskEvents).toEqual(expect.arrayContaining([expect.objectContaining({ relatedEntityId: id, status: 'OPEN' })]));
    expect((await call('POST', `/api/admin/orders/${id}/action`, admin, { action: 'FORCE_CANCEL' })).body).toMatchObject({ fundingStatus: 'RELEASED' });
    expect(app.state().riskEvents).toEqual(expect.arrayContaining([expect.objectContaining({ relatedEntityId: id, status: 'RESOLVED' })]));
    expect(await orderHistory(id)).toEqual([expect.objectContaining({ type: 'ORDER_RELEASE', amount: disputed.totalPrice })]);
    const before = await balance();
    const stopped = await startTestOrder();
    expect((await call('POST', `${stopped}/abort`, buyer)).status).toBe(403);
    expect((await call('POST', `${stopped}/abort`, player)).body).toMatchObject({ status: 'CANCELLED', fundingStatus: 'RELEASED', cancellationReason: 'COMPANION_STOPPED' });
    expect((await call('POST', `${stopped}/abort`, player)).status).toBe(409);
    expect(await orderHistory(stopped.split('/').at(-1)!)).toEqual([]);
    expect(await balance()).toBe(before);
  });

  it('lets operations settle a service dispute exactly once', async () => {
    const before = await balance();
    const path = await startTestOrder();
    expect((await submitProof(path, player)).ok).toBe(true);
    const evidence = new FormData();
    evidence.set('reason', 'Please review the match');
    evidence.set('attachments', new Blob([new Uint8Array(screenshot)], { type: 'image/png' }), 'match.png');
    const disputed = await fetch(app.origin + `${path}/dispute`, {
      method: 'POST', headers: { Authorization: `Bearer ${buyer}` }, body: evidence,
    });
    expect(disputed.status).toBe(200);
    const id = path.split('/').at(-1)!;
    const operation = `/api/admin/orders/${id}/action`;
    const decision = { action: 'SETTLE_DISPUTE' };
    expect((await call('POST', operation, player, decision)).status).toBe(403);
    expect((await call('POST', operation, admin, decision)).body).toMatchObject({
      status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true,
    });
    expect((await call('POST', operation, admin, decision)).status).toBe(409);
    expect((await call('POST', operation, admin, { action: 'FORCE_CANCEL' })).status).toBe(409);
    expect(await balance()).toBe(before - 7);
    expect(await orderHistory(id)).toEqual([expect.objectContaining({ type: 'ORDER_PAY', amount: -7 })]);
    const state = app.state();
    expect(state.walletTransactions.filter(tx => tx.referenceId === id && tx.type === 'INCOME'))
      .toEqual([expect.objectContaining({ amount: 7 })]);
    expect(state.riskEvents).toEqual(expect.arrayContaining([expect.objectContaining({ relatedEntityId: id, status: 'RESOLVED' })]));
    expect(state.auditLogs).toEqual(expect.arrayContaining([expect.objectContaining({ targetId: id, action: 'ORDER_SETTLE_DISPUTE' })]));
  });

  it('saves the selected sub-service and returns the correct counterpart for each party', async () => {
    const companionId = 'local_cp_pubg';
    const path = `/api/admin/companions/${companionId}/operator`;
    const service = { id: 'ranked-duo', name: 'Ranked Duo', unitPrice: 8, unit: 'match' };
    expect((await call('PATCH', path, admin, { services: [service] })).status).toBe(200);
    expect((await call('GET', `/api/companions/${companionId}`)).body.services).toEqual([service]);
    const bought = await call('POST', '/api/orders', buyer, { companionId, serviceId: service.id, quantity: 2 });
    expect(bought.status).toBe(201);
    expect(bought.body).toMatchObject({ gameName: 'PUBG Mobile', serviceName: 'Ranked Duo', serviceUnit: 'match', totalPrice: 16 });
    expect((await call('PATCH', path, admin, { services: [{ ...service, name: 'Renamed', unit: 'hour', unitPrice: 9 }] })).status).toBe(200);
    const listOrder = async (token: string, id: string) => (await call('GET', '/api/orders', token)).body.find((item: { id: string }) => item.id === id);
    expect(await listOrder(buyer, bought.body.id)).toMatchObject({ serviceName: 'Ranked Duo', serviceUnit: 'match', unitPrice: 8, peer: { id: companionId, username: '[LOCAL] PUBG Player' } });
    expect(await listOrder(player, bought.body.id)).toMatchObject({ peer: { id: 'local_buyer_1', username: '[LOCAL] Buyer 1' } });
    expect(await listOrder(buyer, orderId)).toMatchObject({ serviceUnit: 'hour', unitPrice: 7 });
    expect(await listOrder(third, bought.body.id)).toBeUndefined();
  });

  it('accepts a one-star review without replacing the rating', async () => {
    const completed = app.state().orders.find((row: { id: string; status: string }) =>
      row.status === 'COMPLETED' && row.id !== orderId);
    const result = await call('POST', '/api/reviews', buyer, { orderId: completed.id, rating: 1, content: 'One star' });
    expect(result.status).toBe(201);
    expect(result.body.rating).toBe(1);
  });

  it.each(['ORDER', 'COMPANION'])('rejects missing %s targets before recording a report', async targetType => {
    const count = app.state().moderationReports.length;
    const result = await call('POST', '/api/moderation/reports', buyer, {
      targetType, targetId: targetType === 'ORDER' ? 'local_cp_pubg' : orderId, reason: 'Wrong target',
    });
    expect(result).toMatchObject({ status: 404, body: { error: { code: 'REPORT_TARGET_UNAVAILABLE' } } });
    expect(app.state().moderationReports).toHaveLength(count);
  });

  it.each(['ORDER', 'COMPANION'])('deduplicates pending %s reports per reporter until resolved', async targetType => {
    const targetId = targetType === 'ORDER' ? orderId : 'local_cp_pubg';
    const file = (token: string, reason = 'Test report') =>
      call('POST', '/api/moderation/reports', token, { targetType, targetId, reason });
    const count = app.state().moderationReports.length;
    const results = await Promise.all([file(buyer), file(buyer)]);
    expect(results.map(r => r.status).sort()).toEqual([200, 201]);
    const original = results[0].body;
    expect(results[1].body).toEqual(original);
    expect(await file(buyer, 'Retry')).toEqual({ status: 200, body: original });
    const second = await file(targetType === 'ORDER' ? player : third);
    expect(second.status).toBe(201);
    expect(second.body.id).not.toBe(original.id);
    expect(app.state().moderationReports).toHaveLength(count + 2);
    const status = targetType === 'ORDER' ? 'RESOLVED' : 'DISMISSED';
    expect((await call('POST', '/api/admin/operations/reports/' + original.id + '/resolve', admin, { status })).status).toBe(200);
    const again = await file(buyer);
    expect(again.status).toBe(201);
    expect(again.body.id).not.toBe(original.id);
    expect(app.state().moderationReports).toHaveLength(count + 3);
  });

  it('keeps frozen sessions unauthorized and returns an English capability restriction', async () => {
    const update = async (accountStatus: string) => {
      const response = await call('POST', '/api/admin/operations/users/local_buyer_2/account-status', admin,
        { accountStatus, banModules: { ORDER: true } });
      expect(response.status).toBe(200);
    };
    const place = (token: string) => call('POST', '/api/orders', token, { companionId: 'local_cp_pubg', quantity: 1 });
    await update('FROZEN');
    expect(await place(third)).toMatchObject({ status: 401, body: { error: { code: 'AUTH_UNAUTHORIZED' } } });
    await update('ACTIVE');
    const token = await login('buyer2@local.le3eb.invalid');
    const message = 'This action is restricted for your account.';
    expect(await place(token)).toEqual({ status: 403, body: { error: { code: 'ORDER_ACTION_BLOCKED', message }, legacyError: message } });
  });
});
