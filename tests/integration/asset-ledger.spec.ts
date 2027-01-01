import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { ledgerFixture } from '../helpers/ledgerFixture.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { defaultState, migrateState } from '../../backend/state/jsonState.js';
import { buildRefundTrace, createAssetLedgerService, verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';

function ledgerClient(origin: string) {
  const call = async (route: string, token?: string, data?: object) => {
    const r = await fetch(origin + '/api/' + route, { method: data ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token ?? '') },
      body: data && JSON.stringify(data) });
    return { status: r.status, body: await r.json() };
  };
  return call;
}

it.each(['FROZEN', 'RISK_HOLD'])('revokes ordinary sessions and prevents spending after %s', async accountStatus => {
  const app = await ledgerFixture();
  const call = ledgerClient(app.origin);
  const login = async (name: string) => (await call('auth/login', undefined, {
    email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  })).body;
  const funds = () => {
    const { wallets, diamondWallets, orders, walletTransactions, assetLedgerEntries, assetLots, assetAllocationEdges, debtObligations } = app.state();
    return { wallets, diamondWallets, orders, walletTransactions, assetLedgerEntries, assetLots, assetAllocationEdges, debtObligations };
  };
  try {
    const admin = (await login('admin')).token;
    const buyer = await login('buyer1');
    const second = await login('buyer1');
    const update = async (status: string) => {
      expect((await call('admin/operations/users/local_buyer_1/account-status', admin, { accountStatus: status })).status).toBe(200);
    };
    const refresh = (refreshToken: string) => call('auth/refresh', undefined, { refreshToken });
    const order = { companionId: 'local_cp_pubg', quantity: 1 };
    for (const token of [buyer.token, buyer.legacyToken]) expect((await call('wallet/balance', token)).status).toBe(200);
    const before = funds();
    await update(accountStatus);
    for (const [kind, token] of [['jwt', buyer.token], ['legacy', buyer.legacyToken]]) {
      for (const route of ['auth/session', 'wallet/balance', 'tickets', 'account/deletion']) {
        const response = await call(route, token);
        expect(response.status).toBe(401);
      }
      const result = await call('orders', token, { ...order, requestId: 'restricted-' + kind });
      expect(result.status).toBe(401);
    }
    const rotated = await refresh(buyer.refreshToken);
    expect(rotated.status).toBe(401);
    expect(funds()).toEqual(before);
    const restricted = await login('buyer1');
    expect(restricted.kind).toBe('deletion-request');
    expect((await call('account/deletion', restricted.deletionToken)).status).toBe(200);
    await update('ACTIVE');
    for (const token of [buyer.token, buyer.legacyToken, second.token, second.legacyToken, restricted.deletionToken]) {
      expect((await call('account/deletion', token)).status).toBe(401);
    }
    expect((await refresh(second.refreshToken)).status).toBe(401);
    const active = await login('buyer1');
    const fresh = await refresh(active.refreshToken);
    expect(fresh.status).toBe(200);
    const accepted = await call('orders', fresh.body.token, { ...order, requestId: 'reactivated' });
    expect(accepted.status).toBe(201);
    expect(funds().wallets.local_buyer_1.balance).toBe(before.wallets.local_buyer_1.balance - accepted.body.totalPrice);

    // Simulate an older snapshot where changing status did not rotate authVersion.
    await app.restart({}, () => {
      const snapshot = app.state();
      snapshot.users.find((u: { id: string }) => u.id === 'local_buyer_1').accountStatus = accountStatus;
      expect(snapshot.sessions[active.legacyToken]).toBeDefined();
      writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(snapshot));
    });
    const held = funds();
    for (const token of [fresh.body.token, active.legacyToken]) {
      expect((await call('wallet/balance', token)).status).toBe(401);
      expect((await call('orders', token, { ...order, requestId: 'restored' })).status).toBe(401);
    }
    expect(funds()).toEqual(held);
  } finally { await app.stop(); }
}, 60000);

it('keeps debt support available to ordinary sessions and isolates deletion-only proofs', async () => {
  const app = await ledgerFixture(false, true);
  const call = ledgerClient(app.origin);
  const login = async (name: string) => (await call('auth/login', undefined, {
    email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  })).body;
  try {
    const admin = (await login('admin')).token;
    const buyer = (await login('buyer1')).token;
    expect((await call('recharge/chargeback', admin, { transactionId: 'receipt-0' })).status).toBe(200);
    expect(await call('account/deletion', buyer)).toMatchObject({
      status: 200, body: { blocker: 'DELETION_BLOCKED_BY_DEBT', reviewRequired: true },
    });
    const ticket = { subject: 'Account deletion', body: 'Please review my outstanding coin balance.' };
    const created = await call('tickets', buyer, ticket);
    expect(created).toMatchObject({ status: 201, body: { ...ticket, status: 'OPEN' } });
    const detail = 'tickets/' + created.body.id;
    expect((await call(detail, buyer)).status).toBe(200);

    for (const accountStatus of ['FROZEN', 'RISK_HOLD']) {
      expect((await call('admin/operations/users/local_buyer_1/account-status', admin, { accountStatus })).status).toBe(200);
      const restricted = await login('buyer1');
      expect(restricted).toMatchObject({ kind: 'deletion-request', accountStatus, deletionToken: expect.any(String) });
      expect(restricted.token).toBeUndefined();
      expect(restricted.refreshToken).toBeUndefined();
      const proof = restricted.deletionToken;
      expect(await call('account/deletion', proof)).toMatchObject({
        status: 200, body: { blocker: 'DELETION_BLOCKED_BY_DEBT', balance: -80 },
      });
      for (const route of ['account/deletion/code', 'account/deletion']) {
        expect(await call(route, proof, {})).toMatchObject({ status: 409, body: { error: { code: 'DELETION_BLOCKED_BY_DEBT' } } });
      }
      expect((await call('tickets', proof)).status).toBe(401);
      expect((await call('tickets', proof, ticket)).status).toBe(401);
      expect((await call(detail, proof)).status).toBe(401);
      expect((await call(detail + '/replies', proof, { body: ticket.body })).status).toBe(401);
    }
  } finally { await app.stop(); }
}, 120000);

it('serializes retries, blocks deletion and spending, preserves the refund for review and reconciles after restart', async () => {
  const app = await ledgerFixture();
  const call = ledgerClient(app.origin);
  const login = async (name: string) => (await call('auth/login', undefined, {
    email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  })).body.token;
  const finance = 'admin/finance/';
  const user = 'local_buyer_1';
  const url = finance + 'users/' + user + '/ledger';
  try {
    const admin = await login('admin');
    const buyer = await login('buyer1');
    const content = await login('content-admin');
    for (const route of [url, finance + 'debts', finance + 'refunds/receipt-0/trace', finance + 'invariants/check']) {
      expect((await call(route)).status).toBe(401);
      for (const token of [buyer, content]) expect((await call(route, token)).status).toBe(403);
    }
    for (const arg of ['pageSize=99999','start=abc','category=INVALID']) expect((await call(url + '?' + arg, admin)).status).toBe(400);
    expect((await call(finance + 'users/missing/ledger', admin)).status).toBe(404);
    const refunds = await Promise.all(Array.from({ length: 5 }, () => call('recharge/chargeback', admin, { transactionId: 'receipt-0' })));
    expect(refunds.filter(r => r.status === 200)).toHaveLength(1);
    const state = app.state();
    expect(state.users.find((u: { id: string }) => u.id === 'local_buyer_2')).toMatchObject({
      deletionReview: { phase: 'EXECUTION', reason: 'DELETION_BLOCKED_BY_DEBT' },
    });
    expect(state.auditLogs).toContainEqual(expect.objectContaining({ action: 'RECHARGE_CHARGEBACK', targetId: 'purchase-0' }));
    expect(state.riskEvents).toContainEqual(expect.objectContaining({ type: 'NEGATIVE_BALANCE', status: 'OPEN', relatedEntityId: 'purchase-0' }));
    for (const route of ['account/deletion', 'account/deletion/code']) {
      expect(await call(route, buyer, {})).toMatchObject({ status: 409, body: { error: { code: 'DELETION_BLOCKED_BY_DEBT' } } });
    }
    const order = { companionId: 'local_cp_pubg', quantity: 1, requestId: 'card-one-retry' };
    expect((await call('orders', buyer, order)).body.error.code).toBe('WALLET_DEBT_BLOCKED');
    const trace = (await call(finance + 'refunds/receipt-0/trace', admin)).body;
    expect(trace).toMatchObject({ invariantCheck: { balanced: true }, refundSummary: { debtCreated: 80, reclaimedFromOriginLot: 20 } });
    expect(trace.downstream.orders[0].derivedDiamonds).toBe(80);
    expect(state.diamondWallets.local_player_pubg).toMatchObject({ balance: 0, frozenBalance: 160 });
    expect(state.assetLedgerEntries.filter((e: { category: string }) => e.category === 'REFUND_INCOME_HOLD'))
      .toMatchObject(['purchase-1', 'purchase-0'].map(referenceId => ({
        referenceId, userId: 'local_player_pubg', deltas: { DIAMOND_AVAILABLE: -80, DIAMOND_FROZEN: 80 },
      })));
    const policyId = (await call('money/policy')).body.policyId;
    for (let i = 1; i <= 2; i++) {
      const recharge = await call('recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId });
      const verify = { orderId: recharge.body.id, status: 'SUCCESS', transactionId: 'verified-' + i };
      const attempts = await Promise.all(Array.from({ length: 5 }, () => call('recharge/verify', buyer, verify)));
      expect(attempts.every(a => a.status === 409 || a.status === 200)).toBe(true);
      const result = (await call(url + '?category=RECHARGE,DEBT_REPAY', admin)).body;
      expect(result.total).toBe(1 + 2 * i);
      expect(result.balances.recoverableDebt).toBe(i === 1 ? 30 : 0);
      expect(result.reconciliation.balanced).toBe(true);
    }
    const debt = (await call(finance + 'users/' + user + '/debts', admin)).body;
    expect(debt.obligations).toHaveLength(1);
    expect(debt.obligations[0]).toMatchObject({ status: 'SETTLED', repayments: [{ amount: 50 }, { amount: 30 }] });
    const orders = await Promise.all([1,2,3].map(() => call('orders', buyer, order)));
    expect(new Set(orders.map(r => r.body.id)).size).toBe(1);
    expect((await call(url + '?category=ORDER_HOLD', admin)).body.total).toBe(1);
    expect((await call('orders', buyer, { ...order, quantity: 2 })).status).toBe(409);
    await app.restart();
    expect((await call(finance + 'invariants/check', admin)).body.balanced).toBe(true);
    expect(verifyLedgerInvariants(app.state()).violations).toEqual([]);
  } finally { await app.stop(); }
}, 120000);

it('links order, gift, campaign, withdrawal and refund movements without debiting the recipient', () => {
  const state = defaultState();
  const userId = 'buyer', recipient = 'player';
  const service = createAssetLedgerService(state, () => {});
  const rechargeOrderId = 'origin';
  state.rechargeOrders.push({ userId, id: rechargeOrderId, packageId: 'usd_1', coins: 100, amount: 1, paymentMethod: 'APPLE_PAY', status: 'SUCCESS', timestamp: 1 });
  service.recordRecharge({ userId, amount: 100, rechargeOrderId, description: 'Recharge' });
  const reward = service.recordRewardGrant({ userId, rewardId: 'campaign', amount: 20, description: 'Reward', linkedRechargeOrderId: rechargeOrderId });
  service.recordRewardClawback({ userId, lotId: reward.lot!.id, amount: 10, reason: 'Campaign' });
  service.recordGiftSend({ senderUserId: userId, recipientUserId: recipient, coinAmount: 30, diamondAmount: 7, giftId: 'gift' });
  service.recordOrderComplete({ buyerUserId: userId, companionUserId: recipient, orderId: 'order', totalPrice: 60, settlementDiamonds: 37, held: false });
  service.recordWithdrawalHold({ userId: recipient, withdrawalId: 'cancel', diamondAmount: 10 });
  service.recordWithdrawalRelease({ userId: recipient, withdrawalId: 'cancel' });
  service.recordWithdrawalHold({ userId: recipient, withdrawalId: 'settle', diamondAmount: 10 });
  service.recordWithdrawalSettle({ userId: recipient, withdrawalId: 'settle', diamondAmount: 10, fromFrozen: true });
  service.recordRefundClawback({ userId, rechargeOrderId, amount: 100, description: 'Chargeback' });
  expect(service.readUserAccounts(recipient)).toMatchObject({ diamondAvailable: 0, diamondFrozen: 34 });
  const trace = buildRefundTrace(state, rechargeOrderId)!;
  expect(trace.invariantCheck).toMatchObject({ balanced: true, accountedCoins: 100 });
  expect(trace.downstream.linkedRewards).toHaveLength(1);
  expect(trace.downstream.gifts[0].derivedDiamonds).toBe(7);
  expect(trace.downstream.orders[0].derivedDiamonds).toBe(37);
  expect(trace.downstream.orders[0].companionWithdrawals).toEqual([
    expect.objectContaining({ withdrawalId: 'settle', linkedMaxAffectedDiamonds: 3 }),
  ]);
  service.recordRegionClear({ userId: recipient, regionRequestId: 'transfer', targetCoins: 0 });
  service.recordAdminAdjust({ userId, coinDelta: 90, diamondDelta: 5, reason: 'credit' });
  service.recordAccountForfeit({ userId, requestId: 'delete' });
  expect(verifyLedgerInvariants(migrateState(JSON.parse(JSON.stringify(state)))).violations).toEqual([]);
});

it('accounts for a mixed campaign, concurrent lots and withdrawal across all refund lookup keys', () => {
  const state = defaultState();
  const ledger = createAssetLedgerService(state, () => {});
  const userId = 'buyer';
  function credit(id: string, amount: number) {
    state.rechargeOrders.push({ id, userId, amount: 1, coins: amount, packageId: 'usd_1', paymentMethod: 'APPLE_PAY',
      timestamp: 1, transactionId: 'receipt-' + id, status: 'SUCCESS' });
    ledger.recordRecharge({ rechargeOrderId: id, userId, amount, description: 'Recharge', timestamp: 1 });
  }
  credit('R1', 100);
  ledger.recordRewardGrant({ userId, rewardId: 'RW1', linkedRechargeOrderId: 'R1', amount: 20, description: 'Campaign' });
  credit('R2', 50);
  ledger.recordOrderComplete({ buyerUserId: userId, companionUserId: 'C1', orderId: 'O1', held: false,
    totalPrice: 80, settlementDiamonds: 80 });
  ledger.recordGiftSend({ senderUserId: userId, recipientUserId: 'C2', giftId: 'G1', coinAmount: 40, diamondAmount: 40 });
  ledger.recordWithdrawalSettle({ userId: 'C1', withdrawalId: 'W1', diamondAmount: 60, fromFrozen: false });
  const refund = { userId, rechargeOrderId: 'R1', amount: 100, description: 'Refund' };
  const before = structuredClone(state);
  expect(() => createAssetLedgerService(state, () => { throw Error('ENOSPC'); }).recordRefundClawback(refund)).toThrow('ENOSPC');
  expect(state).toEqual(before);
  const posted = ledger.recordRefundClawback(refund);
  const trace = buildRefundTrace(state, 'receipt-R1')!;
  expect(trace.refundSummary).toMatchObject({ reclaimedFromOriginLot: 0, reclaimedFromOtherLots: 50, debtCreated: 50 });
  expect(trace.downstream.orders[0]).toMatchObject({ derivedDiamonds: 80, fundedByOriginLotCoins: 80,
    companionWithdrawals: [{ withdrawalId: 'W1', linkedMaxAffectedDiamonds: 60 }] });
  expect(trace.downstream.gifts[0]).toMatchObject({ derivedDiamonds: 20, fundedByOriginLotCoins: 20 });
  expect(trace.downstream.linkedRewards[0].spentBreakdown).toMatchObject([{ targetType: 'REFUND', amount: 20 }]);
  for (const lookup of ['R1', posted.entry.id]) expect(buildRefundTrace(state, lookup)?.graph).toEqual(trace.graph);
  expect(ledger.readUserAccounts('C1')).toMatchObject({ diamondAvailable: 0, diamondFrozen: 20 });
  expect(ledger.readUserAccounts('C2')).toMatchObject({ diamondAvailable: 20, diamondFrozen: 20 });
  credit('R3', 20);
  credit('R4', 50);
  expect(ledger.readUserAccounts(userId)).toMatchObject({ recoverableDebt: 0, availableCoins: 20 });
  expect(ledger.verifyInvariants().violations).toEqual([]);
});

it('restores original held lots, then automatically repays from released coins', () => {
  const state = defaultState();
  const ledger = createAssetLedgerService(state, () => {});
  const userId = 'buyer', orderId = 'held';
  ledger.recordRecharge({ userId, rechargeOrderId: 'r', amount: 100, description: 'Purchase' });
  ledger.recordRewardGrant({ userId, rewardId: 'rw', amount: 30, description: 'Reward' });
  state.orders.push({ id: orderId, userId, companionId: 'companion', quantity: 1, serviceName: 'test',
    status: 'CREATED', totalPrice: 100, unitPrice: 100, createdAt: 1, fundingStatus: 'HELD', coinSplit: { purchased: 70, gifted: 30 } });
  ledger.recordOrderHold({ userId, orderId, amount: 100 });
  ledger.recordRefundClawback({ userId, rechargeOrderId: 'r', amount: 100, description: 'Refund' });
  expect(ledger.readUserAccounts(userId).recoverableDebt).toBe(70);
  state.orders[0].fundingStatus = 'RELEASED';
  const release = ledger.recordOrderRelease({ userId, orderId });
  expect(release.repaidDebt).toBe(70);
  expect(release.repayEntry?.txGroupId).toBe(release.entry.txGroupId);
  expect(ledger.readUserAccounts(userId)).toMatchObject({ recoverableDebt: 0, availableCoins: 30 });
  expect(ledger.verifyInvariants().violations).toEqual([]);
});

it('serializes full store events and chargebacks after transfer, independent of current regional prices', async () => {
  const app = await ledgerFixture();
  try {
    await app.restart({ REGION_PRICES_JSON: JSON.stringify({ tr: { coinsPerUsd: 25 } }) });
    const call = ledgerClient(app.origin);
    const admin = (await call('auth/login', undefined, {
      email: 'admin@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
    })).body.token;
    const transfer = 'admin/regions/users/local_buyer_1/transfer/';
    const input = { target: 'tr', reason: 'Test transfer' };
    const { token, expiresAt } = (await call(transfer + 'preview', admin, input)).body;
    const confirmed = await call(transfer + 'confirm', admin, { ...input, token, expiresAt, confirmed: true });
    expect(confirmed.body).toMatchObject({ coins: 20, targetCoins: 10 });
    await app.restart({ REGION_PRICES_JSON: JSON.stringify({ tr: { coinsPerUsd: 999 } }) });
    const after = ledgerClient(app.origin);
    const event = (eventId: string) => after('admin/finance/store-refunds', admin, {
      transactionId: 'receipt-0', channel: 'APPLE_PAY', eventId, executed: true, fullRefund: true,
    });
    const cb = () => after('recharge/chargeback', admin, { transactionId: 'receipt-0' });
    const results = await Promise.all([cb(), event('first'), event('first'), cb(), event('second')]);
    expect(results.filter(r => r.body.balanceEffect === 'POSTED')).toHaveLength(1);
    expect((await event('second')).body).toMatchObject({ alreadyRecorded: true, balanceEffect: 'NONE' });
    const state = app.state();
    expect(state.wallets.local_buyer_1).toMatchObject({ balance: -40, recoverableDebt: 40 });
    expect(state.rechargeOrders.find((o: { id: string }) => o.id === 'purchase-0').storeRefundEvents).toHaveLength(2);
    expect(state.walletTransactions.filter((t: { referenceId: string; type: string }) =>
      t.referenceId === 'purchase-0' && t.type === 'REFUND')).toMatchObject([{ amount: -50 }]);
    expect(buildRefundTrace(state, 'second')?.refundSummary).toMatchObject({ mode: 'CLAWBACK', debtCreated: 40 });
    expect(verifyLedgerInvariants(state).violations).toEqual([]);
  } finally { await app.stop(); }
}, 60000);
