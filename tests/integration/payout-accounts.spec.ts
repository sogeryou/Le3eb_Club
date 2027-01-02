import { reviewedAdjust } from '../helpers/financeReview.js';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import bs58check from 'bs58check';
import { expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { validateSnapshot } from '../../scripts/pg-import.js';
import { verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { payoutEnv, wise, confirmedPayout, mockKey } from '../helpers/payoutFixture.js';

it('keeps saved accounts separate from immutable requests and audits each authorized read', async () => {
  const app = await isolatedApp({ secondReviewer: true, startupTimeoutMs: 60000 });
  try {
    const api = async (url: string, token: string, body?: object, key: string = randomUUID(), method = body ? 'POST' : 'GET') => {
      const response = await fetch(app.origin + '/api/' + url, { method, headers: {
        Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Idempotency-Key': key,
      }, body: body && JSON.stringify(body) });
      return { status: response.status, body: await response.json().catch(() => null) };
    };
    const login = async (name: string) => (await api('auth/login', '', {
      email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
    })).body.token;
    const [admin, user, other, reviewer] = await Promise.all(['admin','buyer1','buyer2','content-admin'].map(login));
    const queue = 'admin/operations/withdrawals';
    const saved = 'wallet/payout-account';
    const withdraw = 'wallet/withdraw-requests';
    const apply = (params: object, key?: string) => api(withdraw, user, { diamondAmount: 3000, ...params }, key);
    const address = bs58check.encode(Buffer.from([65, ...Array(20).fill(2)]));
    const usdt = { method: 'USDT', network: 'TRC20', address };
    expect((await reviewedAdjust(app.origin, admin, 'local_buyer_1',
      { diamondDelta: 12000, reason: 'Synthetic payout test' })).status).toBe(200);
    const before = app.state();
    expect((await apply(confirmedPayout)).status).toBe(503);
    await app.restart({ ...payoutEnv, PAYOUT_USDT_ENABLED: 'false' });
    expect((await apply({ account: usdt, confirmed: true })).status).toBe(409);
    for (const invalid of [{}, { account: wise }, { account: wise, confirmed: false },
      { account: { ...wise, name: ' ' }, confirmed: true }, { account: { ...wise, email: 'bad' }, confirmed: true },
      { account: { ...usdt, network: 'ERC20' }, confirmed: true }, { account: { ...usdt, address: 'Tbad' }, confirmed: true },
      { account: { ...usdt, address: address.slice(0, -1) + '1' }, confirmed: true }]) {
      expect((await apply(invalid)).status).toBe(422);
    }
    expect(app.state().diamondWallets).toEqual(before.diamondWallets);
    expect(app.state().withdrawalRequests).toEqual(before.withdrawalRequests);
    const request = { ...confirmedPayout, remember: true };
    const pair = await Promise.all([apply(request, 'account-one'), apply(request, 'account-one')]);
    expect(pair.map(r => r.status).sort()).toEqual([200,201]);
    const id = pair[0].body.id;
    const detail = queue + '/' + id + '/account';
    expect((await apply({ ...request, account: { ...wise, name: 'Changed' } }, 'account-one')).status).toBe(409);
    expect((await api(saved, user)).body.account).toEqual(wise);
    expect((await api(saved, other)).body.account).toBeNull();
    expect((await api(detail, '')).status).toBe(401);
    for (const token of [user, other, reviewer]) expect((await api(detail, token)).status).toBe(403);
    for (const path of [queue, 'admin/reports/withdrawals', withdraw]) {
      const output = JSON.stringify((await api(path, path === withdraw ? user : admin)).body);
      for (const secret of [wise.email, wise.name, 'accountSnapshot', 'sealedReference']) expect(output).not.toContain(secret);
    }
    for (const secret of [wise.email, wise.name]) expect(JSON.stringify(app.state())).not.toContain(secret);
    const rotated = JSON.stringify([mockKey('new'), ...JSON.parse(payoutEnv.PAYOUT_KEYRING)]);
    await app.restart({ PAYOUT_KEYRING: rotated, PAYOUT_USDT_ENABLED: 'true', PAYOUT_WISE_ENABLED: 'false' }, () => {
      const state = app.state();
      const finance = state.users.find(u => u.id === 'local_content_admin')!;
      finance.adminRoleTemplate = 'FINANCE_ADMIN';
      finance.permissions = ['FINANCE_RECON'];
      state.withdrawalRequests.push({ id: 'legacy', userId: 'local_buyer_2', status: 'PENDING', createdAt: Date.now(),
        channel: 'manual', diamondAmount: 3000, feeUsd: 0, payoutUsd: 20 });
      writeFileSync(join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    expect((await api(queue + '/legacy/review', admin, { decision: 'APPROVE' })).body.error.code).toBe('PAYOUT_ACCOUNT_REQUIRED');
    expect((await api(queue + '/legacy/review', admin, { decision: 'REJECT', note: 'Submit again' })).status).toBe(200);
    expect((await apply(confirmedPayout)).status).toBe(409);
    const second = await apply({ account: usdt, confirmed: true, remember: true });
    expect(second.status).toBe(201);
    expect((await api(saved, user)).body.account).toEqual(usdt);
    for (const token of [reviewer, admin, admin]) expect((await api(detail, token)).body.account).toEqual(wise);
    const path = queue + '/' + second.body.id;
    expect((await api(path + '/account', reviewer)).body.account).toEqual(usdt);
    for (let n = 0; n < 2; n++) expect((await api(saved, user, undefined, randomUUID(), 'DELETE')).status).toBe(204);
    expect((await api(saved, user)).body.account).toBeNull();
    expect((await api(path + '/account', admin)).body.account).toEqual(usdt);
    expect((await api(path + '/review', reviewer, { decision: 'APPROVE' })).status).toBe(200);
    const orderRef = 'a1'.repeat(32);
    expect((await api(path + '/mark-paid', admin, { orderRef, paidAt: Date.now() })).body.status).toBe('IN_TRANSIT');
    expect((await api(path + '/confirm-paid', admin, { orderRef, confirmation: 'RECEIVED' })).status).toBe(422);
    expect((await api(path + '/confirm-paid', admin, { orderRef, confirmation: 'CHAIN_SUCCESS' })).body.status).toBe('PAID');
    const after = app.state();
    expect(after.auditLogs.filter(a => a.action === 'WITHDRAW_ACCOUNT_READ')).toHaveLength(5);
    for (const secret of [address, wise.email, wise.name, orderRef]) expect(JSON.stringify(after)).not.toContain(secret);
    expect(verifyLedgerInvariants(after).balanced).toBe(true);
    expect(() => validateSnapshot(after)).not.toThrow();

    // Simulate the post-retention representation, with no recoverable original reference.
    const nextRing = JSON.stringify([mockKey('next'), ...JSON.parse(rotated)]);
    await app.restart({ PAYOUT_KEYRING: nextRing }, () => {
      const state = app.state();
      const settled = state.withdrawalRequests.find(r => r.id === second.body.id)!;
      delete settled.sealedReference;
      delete settled.accountSnapshot;
      writeFileSync(join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    const third = await apply({ account: usdt, confirmed: true });
    const thirdPath = queue + '/' + third.body.id;
    expect((await api(thirdPath + '/review', admin, { decision: 'APPROVE' })).status).toBe(200);
    expect((await api(thirdPath + '/mark-paid', admin, { orderRef: orderRef.toUpperCase(), paidAt: Date.now() })).body.error.code)
      .toBe('WITHDRAWAL_REFERENCE_USED');
    expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
  } finally { await app.stop(); }
}, 210000);
