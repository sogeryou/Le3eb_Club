import { test, expect, type Locator } from '@playwright/test';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { createAssetLedgerService, verifyLedgerInvariants } from '../../backend/domain/assetLedger';
import { financeReviewCopy } from '../../admin/financeReviewCopy';

function reviewTools(app: Awaited<ReturnType<typeof isolatedApp>>, browser: import('@playwright/test').Browser,
  request: import('@playwright/test').APIRequestContext) {
  const user = 'local_buyer_1';
  const balance = () => app.state().wallets[user].balance;
  const open = async (name: string, lang: keyof typeof financeReviewCopy = 'en') => {
    const res = await request.post(app.origin + '/api/auth/login', { data: {
      email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
    } });
    expect(res.ok()).toBe(true);
    const page = await browser.newPage({ viewport: { width: lang === 'ar' ? 390 : 1280, height: 850 } });
    page.setDefaultTimeout(15000);
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, r => r.abort());
    await page.addInitScript(({ key, ui, token, locale }) => {
      localStorage.setItem(key, token);
      localStorage.setItem('le3eb_admin_locale', locale);
      sessionStorage.setItem(ui, '1');
    }, { key: BUSINESS_TOKEN_KEY, ui: BUSINESS_UI_AUTH_KEY, token: (await res.json()).token, locale: lang });
    await page.goto(app.origin + '/admin#users');
    const userRow = lang === 'ar' ? page.locator('p:visible').filter({ hasText: /^local_buyer_1$/ }).locator('..')
      : page.locator('[data-user-row="local_buyer_1"]');
    await userRow.getByRole('button').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    return page;
  };
  const controls = '[data-finance-reviews]';
  const click = (root: Locator, name: string) => root.getByRole('button', { name, exact: true }).click();
  const decide = async (row: Locator, action: string) => {
    await click(row, action);
    await row.getByLabel('Review reason').fill('Checked');
    await click(row, 'Confirm · ' + action);
  };
  return { open, balance, controls, click, decide, user };
}

test('two administrators review financial requests without duplicate posting', async ({ browser, request }) => {
  test.setTimeout(180000);
  const app = await isolatedApp({ secondReviewer: true, client: true, startupTimeoutMs: 90000 });
  const { open, balance, controls, click, decide, user } = reviewTools(app, browser, request);
  try {
    const first = await open('admin');
    const form = first.locator(controls);
    await form.getByLabel('Coins', { exact: true }).fill('70');
    await form.getByLabel('Diamonds', { exact: true }).fill('9');
    await form.getByLabel('Reason', { exact: true }).fill('Test credit');
    const keys: string[] = [];
    // Lose only the response after the real server accepts the first request.
    await first.route('**/wallet-adjust', async route => {
      keys.push(route.request().headers()['idempotency-key']);
      if (keys.length === 1) {
        const result = await route.fetch();
        expect(result.status()).toBe(202);
        await route.abort();
      } else await route.continue();
    });
    await click(form, 'Submit request');
    await expect(form.getByRole('alert')).toBeVisible();
    await click(form, 'Submit request');
    const receipt = form.locator('[data-review-receipt]');
    await expect(receipt).toContainText('Pending second review');
    const id = app.state().financeReviews[0].id;
    await expect(receipt).toContainText(id);
    expect(keys).toEqual([expect.any(String), keys[0]]);
    expect(app.state().financeReviews).toHaveLength(1);
    expect(balance()).toBe(0);
    expect(app.state().diamondWallets[user].balance).toBe(0);
    await expect(form.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
    const second = await open('second');
    const queue = second.locator(controls);
    const row = queue.locator('[data-review-id="' + id + '"]');
    await decide(row, 'Approve');
    await expect(row).toHaveAttribute('data-review-status', 'APPROVED');
    expect(balance()).toBe(70);
    expect(app.state().diamondWallets[user].balance).toBe(9);
    await expect(row.getByRole('button')).toHaveCount(0);
    await click(form, 'Grant coins');
    for (const action of ['Reject', 'Withdraw request']) {
      await form.getByLabel('Coins', { exact: true }).fill('10');
      await form.getByLabel('Reason', { exact: true }).fill(action);
      await click(form, 'Submit request');
      const pending = form.locator('[data-review-status=PENDING]').filter({ hasText: action });
      await expect(pending).toBeVisible();
      if (action === 'Reject') {
        await click(queue, 'Refresh');
        const target = queue.locator('[data-review-status=PENDING]');
        await decide(target, action);
        await expect(target).toHaveCount(0);
        await expect(queue.locator('[data-review-status=REJECTED]')).toHaveCount(1);
      } else {
        await decide(pending, action);
        await expect(form.locator('[data-review-status=WITHDRAWN]')).toHaveCount(1);
      }
      expect(balance()).toBe(70);
    }
    const buyerLogin = await request.post(app.origin + '/api/auth/login', { data: {
      email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
    } });
    const gift = await request.post(app.origin + '/api/gifts/send', { headers: { Authorization: 'Bearer ' + (await buyerLogin.json()).token },
      data: { companionId: 'local_cp_pubg', giftId: 'star', unitPrice: 20, quantity: 1, requestId: crypto.randomUUID() } });
    expect(gift.ok()).toBe(true);
    const source = (await gift.json()).referenceId;
    expect(balance()).toBe(50);
    await click(form, 'Gift refund');
    await form.getByLabel('Original transaction ID').fill(source);
    await form.getByLabel('Coins', { exact: true }).fill('7');
    await form.getByLabel('Reason', { exact: true }).fill('Partial refund');
    await click(form, 'Submit request');
    await expect(form.locator('[data-review-status=PENDING]')).toContainText(source);
    expect(balance()).toBe(50);
    await click(queue, 'Refresh');
    const refund = queue.locator('[data-review-id]').filter({ hasText: source });
    await decide(refund, 'Approve');
    await expect(refund).toHaveAttribute('data-review-status', 'APPROVED');
    expect(balance()).toBe(57);
    const ownerLogin = await request.post(app.origin + '/api/auth/login', { data: {
      email: 'admin@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
    } });
    const frozen = await request.post(app.origin + '/api/admin/operations/users/local_player_pubg/account-status', {
      headers: { Authorization: 'Bearer ' + (await ownerLogin.json()).token }, data: { accountStatus: 'FROZEN' },
    });
    expect(frozen.ok()).toBe(true);
    await form.getByLabel('Original transaction ID').fill(source);
    await form.getByLabel('Coins', { exact: true }).fill('1');
    await form.getByLabel('Reason', { exact: true }).fill('Check frozen recipient');
    await click(form, 'Submit request');
    await expect(receipt).toContainText('On hold for manual verification');
    await click(queue, 'Refresh');
    const held = queue.locator('[data-review-status=VERIFY]');
    await expect(held).toContainText('Approval is unavailable');
    await expect(held.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
    expect(balance()).toBe(57);
    await first.close(); await second.close();
    for (const lang of ['ar','tr','zh'] as const) {
      const page = await open('second', lang);
      const section = page.locator(controls);
      await expect(section).toContainText(financeReviewCopy[lang].APPROVED);
      if (lang === 'ar') expect(await section.evaluate(el => getComputedStyle(el).direction)).toBe('rtl');
      await page.close();
    }
    const content = await open('content-admin');
    await expect(content.locator(controls)).toHaveCount(0);
    await content.close();
    expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
  } finally { await app.stop(); }
});

test('completed orders refund only paid coins and return the original coupon just once', async ({ browser, request }) => {
  test.setTimeout(180000);
  const app = await isolatedApp({ secondReviewer: true, client: true, startupTimeoutMs: 90000 });
  const { open, controls, click, decide, user, balance } = reviewTools(app, browser, request);
  const player = 'local_player_pubg';
  const now = Date.now();
  const examples = [
    { id: 'order-expired', expiry: now - 10000, result: 'EXPIRED' },
    { id: 'order-valid', expiry: now + 86400000, result: 'ACTIVE' },
  ];
  try {
    // Only historical state is seeded. No coupon issue or redemption endpoint is enabled.
    await app.restart({}, () => {
      const state = app.state();
      const ledger = createAssetLedgerService(state, () => {});
      ledger.recordAdminAdjust({ userId: user, coinDelta: 14, reason: 'Historical purchases' });
      for (const { id, expiry } of examples) {
        ledger.recordOrderComplete({ buyerUserId: user, companionUserId: player, orderId: id,
          totalPrice: 7, settlementDiamonds: 5, held: false });
        state.orders.push({ id, userId: user, companionId: 'local_cp_pubg', status: 'COMPLETED',
          unitPrice: 10, quantity: 1, serviceName: 'Fixture', totalPrice: 7, settlementDiamonds: 5,
          settlementDone: true, createdAt: now - 50000, completedAt: now - 30000, updatedAt: now - 30000 });
        state.couponGrants.push({ id: 'grant-' + id, orderId: id, userId: user, templateId: 'old',
          status: 'USED', issuedAt: now - 60000, usedAt: now - 50000, expiresAt: expiry });
      }
      writeFileSync(join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    const first = await open('admin'), second = await open('second');
    const form = first.locator(controls), queue = second.locator(controls);
    await click(form, 'Order refund');
    const endpoint = '**/api/admin/finance/reviews/refunds';
    const keys: string[] = [];
    let lose = false;
    await first.route(endpoint, async route => {
      keys.push(route.request().headers()['idempotency-key']);
      if (!lose) return route.continue();
      lose = false;
      const result = await route.fetch();
      expect(result.status()).toBe(202);
      await route.abort();
    });
    const income = () => app.state().diamondWallets[player].balance;
    expect([balance(), income()]).toEqual([0, 10]);
    for (const { id, expiry, result } of examples) {
      const grant = 'grant-' + id;
      const orders = () => app.state().financeReviews.filter(r => r.sourceId === id);
      const coupon = () => app.state().couponGrants.find(c => c.id === grant);
      const submit = async (amount: number) => {
        await form.getByLabel('Original transaction ID').fill(id);
        await form.getByLabel('Coins', { exact: true }).fill(String(amount));
        await form.getByLabel('Reason', { exact: true }).fill('Historical refund');
        await click(form, 'Submit request');
      };
      for (const [amount, reversal] of [[2, 1], [5, 4]]) {
        const before = [balance(), income()];
        lose = true;
        await submit(amount);
        await expect(form.getByRole('alert')).toBeVisible();
        await click(form, 'Submit request');
        await expect(form.locator('[data-review-receipt]')).toContainText('Pending second review');
        expect(keys.at(-1)).toBe(keys.at(-2));
        expect(orders()).toHaveLength(amount === 2 ? 1 : 2);
        expect([balance(), income()]).toEqual(before);
        const pending = orders().find(r => r.status === 'PENDING')!;
        await click(queue, 'Refresh');
        const row = queue.locator('[data-review-id="' + pending.id + '"]');
        await expect(row).toContainText(id);
        await decide(row, 'Approve');
        await expect(row).toHaveAttribute('data-review-status', 'APPROVED');
        expect([balance(), income()]).toEqual([before[0] + amount, before[1] - reversal]);
        expect(orders().find(r => r.id === pending.id)).toMatchObject({ returnedDiamonds: reversal, decidedBy: 'local_second' });
        expect(coupon()).toMatchObject({ status: amount === 2 ? 'USED' : result, expiresAt: expiry });
        expect(orders().filter(r => r.returnedCouponId === grant)).toHaveLength(amount === 2 ? 0 : 1);
        expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
        const count = app.state().assetLedgerEntries.length;
        const over = first.waitForResponse(r => r.url().endsWith('/reviews/refunds'));
        await submit(amount === 2 ? 6 : 1);
        expect((await over).status()).toBe(409);
        await expect(form.getByRole('alert')).toBeVisible();
        expect(app.state().assetLedgerEntries).toHaveLength(count);
        expect(orders().filter(r => r.returnedCouponId === grant)).toHaveLength(amount === 2 ? 0 : 1);
      }
      expect(orders().reduce((sum, r) => sum + r.coinDelta, 0)).toBe(7);
    }
    expect([balance(), income()]).toEqual([14, 0]);
    expect(app.state().couponGrants).toHaveLength(2);
    await first.close(); await second.close();
  } finally { await app.stop(); }
});

test('a second reviewer resolves the held batch from the financial request panel', async ({ browser, request }) => {
  test.setTimeout(120000);
  const app = await isolatedApp({ seeded: true, secondReviewer: true, client: true, startupTimeoutMs: 90000 });
  const { open, click, decide, user } = reviewTools(app, browser, request);
  try {
    const { recordStoreRefund } = await import('../../backend/domain/storeRefund');
    await app.restart({}, () => {
      const state = app.state();
      const ledger = createAssetLedgerService(state, () => {});
      const buyer = 'local_buyer_2';
      state.rechargeOrders.push({ id: 'r', userId: buyer, transactionId: 'mock', amount: 1, coins: 100,
        packageId: 'p', paymentMethod: 'APPLE_PAY', status: 'SUCCESS', timestamp: Date.now() });
      ledger.recordRecharge({ userId: buyer, rechargeOrderId: 'r', amount: 100, description: 'Test' });
      ledger.recordGiftSend({ senderUserId: buyer, recipientUserId: user, giftId: 'gift', coinAmount: 100, diamondAmount: 70 });
      recordStoreRefund(state, () => {}, 'admin', { transactionId: 'mock', channel: 'APPLE_PAY', eventId: 'evt', executed: true, fullRefund: true });
      writeFileSync(join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    const first = await open('admin');
    const item = first.locator('[data-income-case]');
    await item.getByLabel('Reason').fill('Checked original payment');
    await click(item, 'Recover held diamonds');
    await expect(first.locator('[data-review-receipt]')).toContainText('Pending second review');
    expect(app.state().diamondWallets[user].frozenBalance).toBe(70);
    const second = await open('second');
    const row = second.locator('[data-review-id]').filter({ hasText: 'Recover held diamonds' });
    await decide(row, 'Approve');
    await expect(row).toHaveAttribute('data-review-status', 'APPROVED');
    expect(app.state().diamondWallets[user].frozenBalance ?? 0).toBe(0);
    expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
    await first.close(); await second.close();
  } finally { await app.stop(); }
});
