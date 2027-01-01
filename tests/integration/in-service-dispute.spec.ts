import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

const day = 86_400_000;
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM4sAAAAASUVORK5CYII=', 'base64');

describe.sequential('in-service buyer disputes on a disposable JSON volume', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  let buyer: string, player: string, third: string, admin: string, contentAdmin: string;

  async function api(url: string, token: string, data?: object) {
    const response = await fetch(app.origin + '/api/' + url, {
      method: data ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: data && JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }

  const login = async (name: string) => (await api('auth/login', '', {
    email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  })).body.token;

  beforeAll(async () => {
    app = await isolatedApp();
    [buyer, player, third, admin, contentAdmin] = await Promise.all(
      ['buyer1', 'pubg', 'buyer2', 'admin', 'content-admin'].map(login),
    );
    const { policyId } = (await api('money/policy', buyer)).body;
    const charge = await api('recharge/create', buyer, { policyId, packageId: 'usd_20', paymentMethod: 'GOOGLE_PAY' });
    expect((await api('recharge/verify', buyer, {
      orderId: charge.body.id, transactionId: randomUUID(), receipt: 'sandbox-ok', status: 'SUCCESS',
    })).status).toBe(200);
  }, 60_000);

  afterAll(async () => app?.stop(), 10_000);

  async function placeOrder() {
    const placed = await api('orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
    expect(placed.status).toBe(201);
    return placed.body as { id: string; totalPrice: number; settlementDiamonds: number };
  }

  async function startOrder() {
    const placed = await placeOrder();
    const path = 'orders/' + placed.id;
    for (const [step, actor] of [['accept', player], ['start', buyer], ['start', player]] as const) {
      expect((await api(path + '/' + step, actor, {})).status).toBe(200);
    }
    const detail = await api(path, buyer);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({ status: 'IN_SERVICE', fundingStatus: 'HELD' });
    return detail.body as { id: string; totalPrice: number; settlementDiamonds: number; startedAt: number };
  }

  async function submitProof(id: string) {
    const response = await fetch(app.origin + '/api/orders/' + id + '/submit-completion', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + player, 'Content-Type': 'image/png' },
      body: image,
    });
    return { status: response.status, body: await response.json() };
  }

  async function sendDispute(
    id: string,
    { token = buyer, reason = 'Companion stopped playing mid-service', withAttachment = true, mime = 'image/png', bytes = image } = {},
  ) {
    const form = new FormData();
    if (reason !== undefined) form.set('reason', reason);
    if (withAttachment) form.append('attachments', new Blob([new Uint8Array(bytes)], { type: mime }), 'evidence.png');
    const response = await fetch(app.origin + '/api/orders/' + id + '/dispute', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
      body: form,
    });
    return { status: response.status, body: await response.json() };
  }

  const balances = () => {
    const state = app.state();
    return {
      buyerAvailable: state.wallets.local_buyer_1?.availableCoins ?? state.wallets.local_buyer_1?.balance ?? 0,
      buyerFrozen: state.wallets.local_buyer_1?.frozenCoins ?? 0,
      sellerDiamonds: state.diamondWallets.local_player_pubg?.balance ?? 0,
      balanced: verifyLedgerInvariants(state).balanced,
    };
  };

  const proofDir = () => join(app.root, 'backend/data/order-proofs');
  const listProofEntries = () => (existsSync(proofDir()) ? readdirSync(proofDir()).sort() : []);

  async function startPausedDispute(id: string, reason = 'Mid-service paused dispute', token = buyer) {
    const boundary = '----le3eb-paused-' + randomUUID();
    const prefix = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="reason"\r\n\r\n${reason}\r\n` +
      `--${boundary}\r\nContent-Disposition: form-data; name="attachments"; filename="evidence.png"\r\nContent-Type: image/png\r\n\r\n`,
    );
    const suffix = Buffer.from(`\r\n--${boundary}--\r\n`);
    const body = Buffer.concat([prefix, image, suffix]);
    const splitAt = prefix.length + 8;
    const url = new URL(app.origin + '/api/orders/' + id + '/dispute');
    const beforeUploads = new Set(listProofEntries().filter(name => name.startsWith('.upload-')));

    let responseResolve!: (res: { status: number; body: Record<string, unknown> }) => void;
    let responseReject!: (err: unknown) => void;
    const responsePromise = new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
      responseResolve = resolve;
      responseReject = reject;
    });

    const req = httpRequest({
      hostname: url.hostname,
      port: Number(url.port),
      path: url.pathname,
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': String(body.length),
      },
    }, res => {
      const chunks: Buffer[] = [];
      res.on('data', chunk => chunks.push(Buffer.from(chunk)));
      res.on('end', () => {
        try {
          responseResolve({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        } catch (err) {
          responseReject(err);
        }
      });
    });
    req.on('error', responseReject);
    req.write(body.subarray(0, splitAt));

    // Wait deterministically until server passed pre-check and entered multipart parsing (.upload-* dir created).
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      if (listProofEntries().some(name => name.startsWith('.upload-') && !beforeUploads.has(name))) break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    expect(listProofEntries().some(name => name.startsWith('.upload-') && !beforeUploads.has(name))).toBe(true);

    return {
      finish: () => {
        req.end(body.subarray(splitAt));
        return responsePromise;
      },
    };
  }

  const notificationsFor = async (token: string, orderId: string, orderEvent: string) => {
    const res = await api('notifications/system?includeOrders=true', token);
    expect(res.status).toBe(200);
    return (res.body as Array<{ kind: string; orderId?: string; orderEvent?: string }>)
      .filter(item => item.kind === 'ORDER_CHANGED' && item.orderId === orderId && item.orderEvent === orderEvent);
  };

  it('opens an IN_SERVICE dispute with validation/auth checks, freezes funds, notifies both parties, persists across restart, and refunds buyer cleanly', async () => {
    // Reject CREATED and ACCEPTED orders before service starts
    const created = await placeOrder();
    expect((await sendDispute(created.id)).status).toBe(409);
    expect((await api('orders/' + created.id + '/accept', player, {})).status).toBe(200);
    expect((await sendDispute(created.id)).status).toBe(409);
    expect((await api('orders/' + created.id + '/cancel', buyer, {})).status).toBe(200);

    const started = await startOrder();
    const id = started.id;
    const beforeDispute = balances();

    // Wrong actors rejected
    expect((await sendDispute(id, { token: player })).status).toBe(403);
    expect((await sendDispute(id, { token: third })).status).toBe(403);

    // Invalid payloads rejected with zero side effects
    expect((await api('orders/' + id + '/dispute', buyer, { reason: 'Non-multipart JSON' })).status).toBe(400);
    expect((await sendDispute(id, { reason: '   ' })).status).toBe(400);
    expect((await sendDispute(id, { reason: 'x'.repeat(501) })).status).toBe(400);
    expect((await sendDispute(id, { withAttachment: false })).status).toBe(400);
    expect((await sendDispute(id, { mime: 'image/jpeg', bytes: image })).status).toBe(400);
    expect(app.state().riskEvents.filter((e: { relatedEntityId: string }) => e.relatedEntityId === id)).toHaveLength(0);

    // Valid buyer dispute during IN_SERVICE
    const opened = await sendDispute(id, { reason: 'Companion went AFK mid-match' });
    expect(opened.status).toBe(200);
    expect(opened.body).toMatchObject({
      id,
      status: 'DISPUTED',
      fundingStatus: 'HELD',
      disputeReason: 'Companion went AFK mid-match',
      serviceDisputedAt: expect.any(Number),
      serviceEndedAt: expect.any(Number),
      disputeAttachments: [{ id: expect.any(String), name: 'evidence.png', mime: 'image/png' }],
    });
    expect(opened.body.autoConfirmAt).toBeUndefined();
    expect(opened.body.completionProof).toBeUndefined();
    expect(opened.body.serviceEndedAt).toBe(opened.body.serviceDisputedAt);
    expect(balances()).toEqual(beforeDispute);

    // Both parties notified once without duplicates
    expect(await notificationsFor(buyer, id, 'DISPUTED')).toHaveLength(1);
    expect(await notificationsFor(player, id, 'DISPUTED')).toHaveLength(1);

    // Attachment access control & missing completion proof
    const attId = opened.body.disputeAttachments[0].id as string;
    expect((await fetch(app.origin + `/api/orders/${id}/dispute-attachments/${attId}`, { headers: { Authorization: 'Bearer ' + buyer } })).status).toBe(200);
    expect((await fetch(app.origin + `/api/orders/${id}/dispute-attachments/${attId}`, { headers: { Authorization: 'Bearer ' + player } })).status).toBe(200);
    expect((await fetch(app.origin + `/api/orders/${id}/dispute-attachments/${attId}`, { headers: { Authorization: 'Bearer ' + third } })).status).toBe(403);
    expect((await fetch(app.origin + `/api/admin/orders/${id}/dispute-attachments/${attId}`, { headers: { Authorization: 'Bearer ' + admin } })).status).toBe(200);
    expect((await fetch(app.origin + `/api/orders/${id}/completion-proof`, { headers: { Authorization: 'Bearer ' + buyer } })).status).toBe(404);

    // Duplicate dispute & all competing non-admin transitions rejected with zero extra side effects
    expect((await sendDispute(id, { reason: 'Duplicate attempt' })).status).toBe(409);
    expect((await submitProof(id)).status).toBe(409);
    expect((await api('orders/' + id + '/complete', buyer, {})).status).toBe(409);
    expect((await api('orders/' + id + '/cancel', buyer, {})).status).toBe(409);
    expect((await api('orders/' + id + '/abort', player, {})).status).toBe(409);
    expect((await api('admin/orders/' + id + '/action', admin, { action: 'RESOLVE_DISPUTE' })).status).toBe(409);
    expect(app.state().riskEvents.filter((e: { relatedEntityId: string }) => e.relatedEntityId === id)).toHaveLength(1);
    expect(await notificationsFor(buyer, id, 'DISPUTED')).toHaveLength(1);
    expect(await notificationsFor(player, id, 'DISPUTED')).toHaveLength(1);

    // Restart preserves disputed state and frozen funds
    await app.restart();
    const afterRestart = await api('orders/' + id, buyer);
    expect(afterRestart.status).toBe(200);
    expect(afterRestart.body).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD', serviceDisputedAt: opened.body.serviceDisputedAt });
    expect(afterRestart.body.autoConfirmAt).toBeUndefined();
    expect(balances()).toEqual(beforeDispute);

    // Admin ruling 1: full refund to buyer (FORCE_CANCEL)
    const refunded = await api('admin/orders/' + id + '/action', admin, { action: 'FORCE_CANCEL' });
    expect(refunded.status).toBe(200);
    expect(refunded.body).toMatchObject({ status: 'CANCELLED', fundingStatus: 'RELEASED', cancellationReason: 'ADMIN_CANCELLED' });
    const afterRefund = balances();
    expect(afterRefund).toEqual({
      buyerAvailable: beforeDispute.buyerAvailable + started.totalPrice,
      buyerFrozen: beforeDispute.buyerFrozen - started.totalPrice,
      sellerDiamonds: beforeDispute.sellerDiamonds,
      balanced: true,
    });
    expect(await notificationsFor(buyer, id, 'CANCELLED')).toHaveLength(1);
    expect(await notificationsFor(player, id, 'CANCELLED')).toHaveLength(1);

    // Replay / conflicting follow-up admin actions produce zero drift
    expect((await api('admin/orders/' + id + '/action', admin, { action: 'FORCE_CANCEL' })).status).toBe(200);
    expect((await api('admin/orders/' + id + '/action', admin, { action: 'SETTLE_DISPUTE' })).status).toBe(409);
    expect(balances()).toEqual(afterRefund);
    expect(await notificationsFor(buyer, id, 'CANCELLED')).toHaveLength(1);
    expect(await notificationsFor(player, id, 'CANCELLED')).toHaveLength(1);
    const refundTxs = app.state().walletTransactions.filter((tx: { referenceId: string }) => tx.referenceId === id);
    expect(refundTxs.filter((tx: { type: string }) => tx.type === 'ORDER_RELEASE')).toHaveLength(1);
    expect(refundTxs.filter((tx: { type: string }) => tx.type === 'ORDER_PAY' || tx.type === 'INCOME')).toHaveLength(0);

    // Restart preserves post-refund balances
    await app.restart();
    expect(balances()).toEqual(afterRefund);
  }, 90_000);

  it('supports admin full payout to companion (SETTLE_DISPUTE) from an IN_SERVICE dispute and still blocks start-issue settlement', async () => {
    const started = await startOrder();
    const id = started.id;
    const beforeDispute = balances();

    const opened = await sendDispute(id, { reason: 'Disagree on result during match' });
    expect(opened.status).toBe(200);
    expect(opened.body.completionProof).toBeUndefined();

    // Non-admin and wrong-permission admin cannot settle
    expect((await api('admin/orders/' + id + '/action', player, { action: 'SETTLE_DISPUTE' })).status).toBe(403);
    expect((await api('admin/orders/' + id + '/action', contentAdmin, { action: 'SETTLE_DISPUTE' })).status).toBe(403);

    // Admin ruling 2: full payout to companion
    const settled = await api('admin/orders/' + id + '/action', admin, { action: 'SETTLE_DISPUTE' });
    expect(settled.status).toBe(200);
    expect(settled.body).toMatchObject({
      id,
      status: 'COMPLETED',
      fundingStatus: 'SPENT',
      settlementDone: true,
      serviceEndedAt: opened.body.serviceEndedAt,
    });
    const afterPayout = balances();
    expect(afterPayout).toEqual({
      buyerAvailable: beforeDispute.buyerAvailable,
      buyerFrozen: beforeDispute.buyerFrozen - started.totalPrice,
      sellerDiamonds: beforeDispute.sellerDiamonds + started.settlementDiamonds,
      balanced: true,
    });
    expect(await notificationsFor(buyer, id, 'COMPLETED')).toHaveLength(1);
    expect(await notificationsFor(player, id, 'COMPLETED')).toHaveLength(1);
    expect(app.state().riskEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({ relatedEntityId: id, type: 'ORDER_DISPUTE', status: 'RESOLVED' }),
    ]));
    expect(app.state().auditLogs).toEqual(expect.arrayContaining([
      expect.objectContaining({ targetId: id, action: 'ORDER_SETTLE_DISPUTE' }),
    ]));

    // Repeat payout, force cancel, or repeat dispute all rejected with zero double-credit
    expect((await api('admin/orders/' + id + '/action', admin, { action: 'SETTLE_DISPUTE' })).status).toBe(409);
    expect((await api('admin/orders/' + id + '/action', admin, { action: 'FORCE_CANCEL' })).status).toBe(409);
    expect((await sendDispute(id)).status).toBe(409);
    expect(balances()).toEqual(afterPayout);
    const txs = app.state().walletTransactions.filter((tx: { referenceId: string }) => tx.referenceId === id);
    expect(txs.filter((tx: { type: string }) => tx.type === 'ORDER_PAY')).toHaveLength(1);
    expect(txs.filter((tx: { type: string }) => tx.type === 'INCOME')).toHaveLength(1);
    expect(txs.filter((tx: { type: string }) => tx.type === 'ORDER_RELEASE')).toHaveLength(0);

    // Post-payout state survives restart cleanly
    await app.restart();
    expect((await api('orders/' + id, player)).body).toMatchObject({ status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true });
    expect(balances()).toEqual(afterPayout);

    // Guard check: ACCEPTED start-issue dispute still cannot be settled to companion
    const preStart = await placeOrder();
    expect((await api('orders/' + preStart.id + '/accept', player, {})).status).toBe(200);
    expect((await api('orders/' + preStart.id + '/report-start-issue', player, { reason: 'Buyer unreachable' })).status).toBe(200);
    expect((await api('admin/orders/' + preStart.id + '/action', admin, { action: 'SETTLE_DISPUTE' })).status).toBe(409);
    expect((await api('admin/orders/' + preStart.id + '/action', admin, { action: 'FORCE_CANCEL' })).status).toBe(200);
    expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
  }, 90_000);

  it('handles duplicate disputes, IN_SERVICE races, admin ruling races, and AWAITING_COMPLETION auto-confirm mutual exclusion cleanly', async () => {
    // 1. Concurrent duplicate disputes during IN_SERVICE -> exactly one 200
    const dupOrder = await startOrder();
    const dupResults = await Promise.all([
      sendDispute(dupOrder.id, { reason: 'Concurrent 1' }),
      sendDispute(dupOrder.id, { reason: 'Concurrent 2' }),
      sendDispute(dupOrder.id, { reason: 'Concurrent 3' }),
    ]);
    expect(dupResults.map(r => r.status).sort()).toEqual([200, 409, 409]);
    expect(app.state().riskEvents.filter((e: { relatedEntityId: string }) => e.relatedEntityId === dupOrder.id)).toHaveLength(1);
    expect(await notificationsFor(buyer, dupOrder.id, 'DISPUTED')).toHaveLength(1);
    expect(await notificationsFor(player, dupOrder.id, 'DISPUTED')).toHaveLength(1);

    // 2. Concurrent admin ruling race on that disputed order (SETTLE_DISPUTE vs FORCE_CANCEL vs SETTLE_DISPUTE)
    const beforeAdminRace = balances();
    const rulingResults = await Promise.all([
      api('admin/orders/' + dupOrder.id + '/action', admin, { action: 'SETTLE_DISPUTE' }),
      api('admin/orders/' + dupOrder.id + '/action', admin, { action: 'FORCE_CANCEL' }),
      api('admin/orders/' + dupOrder.id + '/action', admin, { action: 'SETTLE_DISPUTE' }),
    ]);
    expect(rulingResults.filter(r => r.status === 200)).toHaveLength(1);
    expect(rulingResults.filter(r => r.status === 409)).toHaveLength(2);
    const ruledOrder = app.state().orders.find((o: { id: string }) => o.id === dupOrder.id);
    const ruledTxs = app.state().walletTransactions.filter((tx: { referenceId: string }) => tx.referenceId === dupOrder.id);
    if (ruledOrder.status === 'COMPLETED') {
      expect(ruledTxs.filter((tx: { type: string }) => tx.type === 'ORDER_PAY')).toHaveLength(1);
      expect(ruledTxs.filter((tx: { type: string }) => tx.type === 'INCOME')).toHaveLength(1);
      expect(ruledTxs.filter((tx: { type: string }) => tx.type === 'ORDER_RELEASE')).toHaveLength(0);
      expect(balances()).toEqual({
        buyerAvailable: beforeAdminRace.buyerAvailable,
        buyerFrozen: beforeAdminRace.buyerFrozen - dupOrder.totalPrice,
        sellerDiamonds: beforeAdminRace.sellerDiamonds + dupOrder.settlementDiamonds,
        balanced: true,
      });
    } else {
      expect(ruledOrder.status).toBe('CANCELLED');
      expect(ruledTxs.filter((tx: { type: string }) => tx.type === 'ORDER_RELEASE')).toHaveLength(1);
      expect(ruledTxs.filter((tx: { type: string }) => tx.type === 'ORDER_PAY' || tx.type === 'INCOME')).toHaveLength(0);
      expect(balances()).toEqual({
        buyerAvailable: beforeAdminRace.buyerAvailable + dupOrder.totalPrice,
        buyerFrozen: beforeAdminRace.buyerFrozen - dupOrder.totalPrice,
        sellerDiamonds: beforeAdminRace.sellerDiamonds,
        balanced: true,
      });
    }

    // 3. Race: IN_SERVICE dispute vs submit-completion -> strictly mutually exclusive ([200, 409]), zero orphan files
    const proofRace = await startOrder();
    const beforeProofRace = balances();
    const filesBeforeRace = listProofEntries();
    const [disputeRes, proofRes] = await Promise.all([
      sendDispute(proofRace.id, { reason: 'Racing proof submit' }),
      submitProof(proofRace.id),
    ]);
    expect([disputeRes.status, proofRes.status].sort()).toEqual([200, 409]);
    const proofRaceOrder = (await api('orders/' + proofRace.id, buyer)).body;
    const filesAfterRace = listProofEntries();
    expect(filesAfterRace.filter(name => name.startsWith('.upload-'))).toEqual([]);
    if (disputeRes.status === 200) {
      expect(proofRaceOrder).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD' });
      expect(proofRaceOrder.autoConfirmAt).toBeUndefined();
      expect(proofRaceOrder.completionProof).toBeUndefined();
      expect(filesAfterRace.length).toBe(filesBeforeRace.length + 1);
    } else {
      expect(proofRaceOrder).toMatchObject({ status: 'AWAITING_COMPLETION', fundingStatus: 'HELD', completionProof: { id: expect.any(String) } });
      expect(proofRaceOrder.autoConfirmAt).toBe(proofRaceOrder.completionProof.submittedAt + day);
      expect(filesAfterRace.length).toBe(filesBeforeRace.length + 1);
    }
    expect(balances()).toEqual(beforeProofRace);
    expect((await api('admin/orders/' + proofRace.id + '/action', admin, { action: 'FORCE_CANCEL' })).status).toBe(200);

    // 4. Race: IN_SERVICE dispute vs manual complete vs companion abort -> terminal transition wins cleanly
    const terminalRace = await startOrder();
    const termResults = await Promise.all([
      api('orders/' + terminalRace.id + '/complete', buyer, {}),
      api('orders/' + terminalRace.id + '/abort', player, {}),
      sendDispute(terminalRace.id, { reason: 'Racing terminal transition' }),
    ]);
    expect(termResults.filter(r => r.status === 200)).toHaveLength(1);
    expect(termResults.filter(r => r.status === 409)).toHaveLength(2);
    const termState = app.state();
    const termOrder = termState.orders.find((o: { id: string }) => o.id === terminalRace.id);
    const termMovements = termState.walletTransactions.filter((tx: { referenceId: string; type: string }) =>
      tx.referenceId === terminalRace.id && ['ORDER_PAY', 'ORDER_RELEASE'].includes(tx.type));
    expect(termMovements).toHaveLength(termOrder.status === 'DISPUTED' ? 0 : 1);
    expect(verifyLedgerInvariants(termState).balanced).toBe(true);
    if (termOrder.status === 'DISPUTED') {
      expect((await api('admin/orders/' + terminalRace.id + '/action', admin, { action: 'FORCE_CANCEL' })).status).toBe(200);
    }

    // 5. AWAITING_COMPLETION dispute clears autoConfirmAt, and expired auto-confirm rejects late dispute
    const awaiting = await startOrder();
    const submitted = await submitProof(awaiting.id);
    expect(submitted.status).toBe(200);
    expect(submitted.body.autoConfirmAt).toBe(submitted.body.completionProof.submittedAt + day);
    const awaitingDispute = await sendDispute(awaiting.id, { reason: 'Proof mismatch' });
    expect(awaitingDispute.status).toBe(200);
    expect(awaitingDispute.body.autoConfirmAt).toBeUndefined();
    expect((await api('admin/orders/' + awaiting.id + '/action', admin, { action: 'FORCE_CANCEL' })).status).toBe(200);

    const expiring = await startOrder();
    const expiringProof = await submitProof(expiring.id);
    expect(expiringProof.status).toBe(200);
    await app.restart({}, () => {
      const state = app.state();
      const target = state.orders.find((o: { id: string }) => o.id === expiring.id);
      target.completionProof.submittedAt = Date.now() - day - 2_000;
      target.autoConfirmAt = Date.now() - 2_000;
      writeFileSync(join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    expect((await sendDispute(expiring.id, { reason: 'Too late after auto-confirm' })).status).toBe(409);
    expect((await api('orders/' + expiring.id, buyer)).body).toMatchObject({ status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true });
    expect(app.state().riskEvents.filter((e: { relatedEntityId: string }) => e.relatedEntityId === expiring.id)).toHaveLength(0);
    expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
  }, 120_000);

  it('enforces strict mutual exclusion between IN_SERVICE dispute and submit-completion in both orderings with zero orphan attachments', async () => {
    // Ordering A (deterministic): dispute starts on IN_SERVICE, pauses mid-upload; submit-completion wins first.
    const orderA = await startOrder();
    const filesBeforeA = listProofEntries();
    const pausedDispute = await startPausedDispute(orderA.id, 'Concurrent IN_SERVICE dispute');

    const proofWon = await submitProof(orderA.id);
    expect(proofWon.status).toBe(200);
    expect(proofWon.body).toMatchObject({ status: 'AWAITING_COMPLETION', fundingStatus: 'HELD', completionProof: { id: expect.any(String) } });
    expect(proofWon.body.autoConfirmAt).toBe(proofWon.body.completionProof.submittedAt + day);

    const disputeLost = await pausedDispute.finish();
    expect(disputeLost.status).toBe(409);
    expect((disputeLost.body.error as { code: string }).code).toBe('ORDER_INVALID_TRANSITION');

    // Only the winning completion proof file exists; zero temp dirs and zero orphan dispute attachments.
    const filesAfterA = listProofEntries();
    expect(filesAfterA).toEqual([...filesBeforeA, proofWon.body.completionProof.id as string].sort());
    expect((await api('orders/' + orderA.id, buyer)).body).toMatchObject({
      status: 'AWAITING_COMPLETION',
      fundingStatus: 'HELD',
      autoConfirmAt: proofWon.body.autoConfirmAt,
    });
    expect(app.state().riskEvents.filter((e: { relatedEntityId: string }) => e.relatedEntityId === orderA.id)).toHaveLength(0);
    expect(await notificationsFor(buyer, orderA.id, 'DISPUTED')).toHaveLength(0);
    expect(await notificationsFor(player, orderA.id, 'DISPUTED')).toHaveLength(0);

    // A NEW dispute cleanly initiated during AWAITING_COMPLETION still succeeds and clears autoConfirmAt.
    const freshAwaitingDispute = await sendDispute(orderA.id, { reason: 'Fresh dispute after proof' });
    expect(freshAwaitingDispute.status).toBe(200);
    expect(freshAwaitingDispute.body).toMatchObject({
      status: 'DISPUTED',
      fundingStatus: 'HELD',
      completionProof: { id: proofWon.body.completionProof.id },
    });
    expect(freshAwaitingDispute.body.autoConfirmAt).toBeUndefined();
    expect(await notificationsFor(buyer, orderA.id, 'DISPUTED')).toHaveLength(1);
    expect(await notificationsFor(player, orderA.id, 'DISPUTED')).toHaveLength(1);

    // Exact original-request replay returns cleanly with 409, zero orphan files, and zero duplicate notifications.
    const filesAfterFreshA = listProofEntries();
    const replayA = await sendDispute(orderA.id, { reason: 'Fresh dispute after proof' });
    expect(replayA.status).toBe(409);
    expect(replayA.body.error.code).toBe('ORDER_INVALID_TRANSITION');
    expect(listProofEntries()).toEqual(filesAfterFreshA);
    expect(await notificationsFor(buyer, orderA.id, 'DISPUTED')).toHaveLength(1);
    expect(await notificationsFor(player, orderA.id, 'DISPUTED')).toHaveLength(1);
    expect((await api('admin/orders/' + orderA.id + '/action', admin, { action: 'FORCE_CANCEL' })).status).toBe(200);

    // Ordering B (deterministic): IN_SERVICE dispute wins first; submit-completion loses with 409 and zero orphan proof.
    const orderB = await startOrder();
    const filesBeforeB = listProofEntries();
    const disputeWon = await sendDispute(orderB.id, { reason: 'Dispute won during service' });
    expect(disputeWon.status).toBe(200);
    expect(disputeWon.body).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD' });
    expect(disputeWon.body.autoConfirmAt).toBeUndefined();
    expect(disputeWon.body.completionProof).toBeUndefined();
    const attIdB = disputeWon.body.disputeAttachments[0].id as string;

    const proofLost = await submitProof(orderB.id);
    expect(proofLost.status).toBe(409);
    expect(proofLost.body.error.code).toBe('ORDER_INVALID_TRANSITION');
    expect(listProofEntries()).toEqual([...filesBeforeB, attIdB].sort());

    // Exact original-request replay produces zero orphan attachments, zero extra risk events, zero duplicate notifications.
    const replayB = await sendDispute(orderB.id, { reason: 'Dispute won during service' });
    expect(replayB.status).toBe(409);
    expect(replayB.body.error.code).toBe('ORDER_INVALID_TRANSITION');
    expect(listProofEntries()).toEqual([...filesBeforeB, attIdB].sort());
    expect(app.state().riskEvents.filter((e: { relatedEntityId: string }) => e.relatedEntityId === orderB.id)).toHaveLength(1);
    expect(await notificationsFor(buyer, orderB.id, 'DISPUTED')).toHaveLength(1);
    expect(await notificationsFor(player, orderB.id, 'DISPUTED')).toHaveLength(1);
    expect((await api('admin/orders/' + orderB.id + '/action', admin, { action: 'FORCE_CANCEL' })).status).toBe(200);
    expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
  }, 90_000);
});
