import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';

const day = 86_400_000;
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM4sAAAAASUVORK5CYII=', 'base64');
describe.sequential('completion window on a disposable JSON volume', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  let buyer: string, player: string, admin: string, content: string;
  async function api(url: string, token: string, data?: object) {
    const response = await fetch(app.origin + '/api/' + url, {
      method: data ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: data && JSON.stringify(data),
    });
    return { status: response.status, body: await response.json() };
  }
  const login = async (name: string) => (await api('auth/login', '', {
    email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  })).body.token;
  beforeAll(async () => {
    app = await isolatedApp();
    [buyer, player, admin, content] = await Promise.all(['buyer1', 'pubg', 'admin', 'content-admin'].map(login));
    const { policyId } = (await api('money/policy', buyer)).body;
    const charge = await api('recharge/create', buyer, { policyId, packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY' });
    expect((await api('recharge/verify', buyer, { orderId: charge.body.id, transactionId: randomUUID(), receipt: 'sandbox-ok', status: 'SUCCESS' })).status).toBe(200);
  }, 60_000);
  afterAll(async () => app?.stop(), 10_000);

  async function submit() {
    const placed = await api('orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
    expect(placed.status).toBe(201);
    const path = 'orders/' + placed.body.id;
    for (const [step, actor] of [['accept', player], ['start', buyer], ['start', player]]) {
      expect((await api(path + '/' + step, actor, {})).status).toBe(200);
    }
    const proof = await fetch(app.origin + '/api/' + path + '/submit-completion', {
      method: 'POST', headers: { Authorization: 'Bearer ' + player, 'Content-Type': 'image/png' }, body: image,
    });
    expect(proof.status).toBe(200);
    const submitted = await proof.json();
    expect(submitted.autoConfirmAt).toBe(submitted.completionProof.submittedAt + day);
    return submitted;
  }
  const freeze = async (accountStatus: string) => {
    expect((await api('admin/operations/users/local_buyer_1/account-status', admin, { accountStatus })).status).toBe(200);
  };
  const changeClock = (id: string, deadline?: number) => app.restart({}, () => {
    const state = app.state();
    const order = state.orders.find((o: { id: string }) => o.id === id);
    order.completionProof.submittedAt = (deadline ?? Date.now() - day) - day;
    order.autoConfirmAt = deadline;
    writeFileSync(join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
  });
  const events = (id: string, event: string) => app.state().systemNotifications
    .filter((n: { orderId: string; orderEvent: string }) => n.orderId === id && n.orderEvent === event)
    .map((n: { recipientId: string }) => n.recipientId).sort();
  const sendDispute = async (id: string, token = buyer, reason = 'Match incomplete') => {
    const evidence = new FormData();
    evidence.set('reason', reason);
    evidence.append('attachments', new Blob([new Uint8Array(image)], { type: 'image/png' }), 'proof.png');
    const response = await fetch(app.origin + '/api/orders/' + id + '/dispute', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: evidence,
    });
    return { status: response.status, body: await response.json() };
  };
  const balances = () => {
    const state = app.state();
    return {
      buyerAvailable: state.wallets.local_buyer_1?.availableCoins ?? state.wallets.local_buyer_1?.balance ?? 0,
      buyerFrozen: state.wallets.local_buyer_1?.frozenCoins ?? 0,
      sellerDiamonds: state.diamondWallets.local_player_pubg?.balance ?? 0,
      balanced: verifyLedgerInvariants(state).balanced,
    };
  };

  it('preserves the first rollout deadline and permits staff cancellation while the buyer is frozen', async () => {
    const { id } = await submit();
    const url = 'orders/' + id;
    const before = Date.now();
    await changeClock(id);
    const deadline = (await api(url, buyer)).body.autoConfirmAt;
    expect(deadline).toBeGreaterThanOrEqual(before + day);
    expect(deadline).toBeLessThanOrEqual(Date.now() + day);
    await app.restart();
    expect((await api(url, player)).body.autoConfirmAt).toBe(deadline);
    expect((await api('admin/' + url, admin)).body.autoConfirmAt).toBe(deadline);
    expect((await api('admin/' + url, content)).status).toBe(403);
    expect((await api('admin/' + url, buyer)).status).toBe(403);
    expect((await api(url, content)).status).toBe(403);
    await freeze('FROZEN');
    expect((await api(url + '/dispute', buyer, {})).status).toBe(401);
    expect((await api('admin/' + url + '/action', admin, { action: 'FORCE_CANCEL' })).body.fundingStatus).toBe('RELEASED');
    await freeze('ACTIVE');
    buyer = await login('buyer1');
  }, 60_000);

  it('serializes simultaneous confirmation retries, dispute and staff cancellation', async () => {
    const { id, completionProof } = await submit();
    const url = 'orders/' + id;
    const responses = await Promise.all([
      api(url + '/complete', buyer, { proofId: completionProof.id }),
      api('admin/' + url + '/action', admin, { action: 'FORCE_CANCEL' }),
      sendDispute(id),
      api(url + '/complete', buyer, { proofId: completionProof.id }),
    ]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409, 409, 409]);
    const state = app.state();
    const order = state.orders.find((o: { id: string }) => o.id === id);
    const movements = state.walletTransactions.filter((tx: { referenceId: string; type: string }) =>
      tx.referenceId === id && ['ORDER_PAY', 'ORDER_RELEASE'].includes(tx.type));
    expect(state.agencyOrderAttributions.filter((r: { id: string }) => r.id === id))
      .toHaveLength(order.status === 'COMPLETED' ? 1 : 0);
    expect(movements).toHaveLength(order.status === 'DISPUTED' ? 0 : 1);
    expect(verifyLedgerInvariants(state).balanced).toBe(true);
  });

  it('stops the countdown cleanly once the buyer disputes before expiry', async () => {
    const { id } = await submit();
    const before = balances();
    const disputed = await sendDispute(id, buyer, 'Service stopped early');
    expect(disputed.status).toBe(200);
    expect(disputed.body).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD' });
    await changeClock(id, Date.now() - 1_000);
    expect((await api('orders/' + id, buyer)).body).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD' });
    expect((await api('admin/orders/' + id, admin)).body).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD' });
    expect(events(id, 'COMPLETION_REMINDER')).toEqual([]);
    expect(events(id, 'COMPLETED')).toEqual([]);
    const state = app.state();
    const settled = state.walletTransactions.filter((tx: { referenceId: string; type: string }) =>
      tx.referenceId === id && ['ORDER_PAY', 'INCOME', 'ORDER_RELEASE'].includes(tx.type));
    expect(settled).toHaveLength(0);
    expect(balances()).toEqual(before);
  }, 60_000);

  it('settles once past expiry under concurrent reads and rejects racing manual/dispute/cancel', async () => {
    const { id, completionProof, totalPrice, settlementDiamonds } = await submit();
    const url = 'orders/' + id;
    const before = balances();
    await changeClock(id, Date.now() - 1_000);
    const [buyerRead, adminRead, adminList, manual, dispute, cancel] = await Promise.all([
      api(url, buyer),
      api('admin/' + url, admin),
      api('admin/orders?status=AWAITING_COMPLETION', admin),
      api(url + '/complete', buyer, { proofId: completionProof.id }),
      sendDispute(id, buyer, 'Late dispute'),
      api('admin/' + url + '/action', admin, { action: 'FORCE_CANCEL' }),
    ]);
    expect(buyerRead.status).toBe(200);
    expect(buyerRead.body).toMatchObject({ status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true });
    expect(adminRead.status).toBe(200);
    expect(adminRead.body).toMatchObject({ status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true });
    expect(adminList.status).toBe(200);
    expect(adminList.body.items.some((item: { id: string }) => item.id === id)).toBe(false);
    expect(manual.status).toBe(409);
    expect(dispute.status).toBe(409);
    expect(cancel.status).toBe(409);
    const afterExpiry = balances();
    expect(afterExpiry).toEqual({
      buyerAvailable: before.buyerAvailable,
      buyerFrozen: before.buyerFrozen - totalPrice,
      sellerDiamonds: before.sellerDiamonds + settlementDiamonds,
      balanced: true,
    });
    await app.restart();
    expect((await api(url, player)).body).toMatchObject({ status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true });
    expect(balances()).toEqual(afterExpiry);
    const state = app.state();
    expect(state.agencyOrderAttributions.filter((r: { id: string }) => r.id === id)).toMatchObject([
      { id, recipientId: 'local_player_pubg', diamonds: settlementDiamonds, ownerOrder: false },
    ]);
    const movements = state.walletTransactions.filter((tx: { referenceId: string }) => tx.referenceId === id);
    for (const type of ['ORDER_PAY', 'INCOME']) expect(movements.filter((tx: { type: string }) => tx.type === type)).toHaveLength(1);
  }, 90_000);

  it('catches up once across downtime without unfreezing the buyer or double-crediting on restart', async () => {
    const { id, completionProof, totalPrice, settlementDiamonds } = await submit();
    const url = 'orders/' + id;
    const before = balances();
    await freeze('FROZEN');
    await changeClock(id, Date.now() + 1_800_000);
    const parties = ['local_buyer_1', 'local_player_pubg'];
    expect(events(id, 'COMPLETION_REMINDER')).toEqual(parties);
    await changeClock(id, Date.now() - 1000);
    expect((await api(url, player)).body).toMatchObject({ status: 'COMPLETED', fundingStatus: 'SPENT' });
    expect((await api('admin/' + url + '/action', admin, { action: 'FORCE_CANCEL' })).status).toBe(409);
    expect((await api(url + '/complete', buyer, { proofId: completionProof.id })).status).toBe(401);
    const afterSettlement = balances();
    expect(afterSettlement).toEqual({
      buyerAvailable: before.buyerAvailable,
      buyerFrozen: before.buyerFrozen - totalPrice,
      sellerDiamonds: before.sellerDiamonds + settlementDiamonds,
      balanced: true,
    });
    expect(app.state().users.find((u: { id: string }) => u.id === 'local_buyer_1')?.accountStatus).toBe('FROZEN');
    await app.restart();
    expect((await api(url, player)).body).toMatchObject({ status: 'COMPLETED', fundingStatus: 'SPENT' });
    expect(balances()).toEqual(afterSettlement);
    expect(events(id, 'COMPLETION_REMINDER')).toEqual(parties);
    expect(events(id, 'COMPLETED')).toEqual(parties);
    const state = app.state();
    expect(state.agencyOrderAttributions.filter((r: { id: string }) => r.id === id)).toMatchObject([
      { id, recipientId: 'local_player_pubg', diamonds: settlementDiamonds, ownerOrder: false },
    ]);
    const movements = state.walletTransactions.filter((tx: { referenceId: string }) => tx.referenceId === id);
    for (const type of ['ORDER_PAY', 'INCOME']) expect(movements.filter((tx: { type: string }) => tx.type === type)).toHaveLength(1);
    expect(verifyLedgerInvariants(state).balanced).toBe(true);
    await freeze('ACTIVE');
    buyer = await login('buyer1');
  }, 90_000);
});
