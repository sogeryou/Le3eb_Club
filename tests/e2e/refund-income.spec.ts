import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';
import { createAssetLedgerService, verifyLedgerInvariants } from '../../backend/domain/assetLedger';
import { confirmedPayout, payoutEnv } from '../helpers/payoutFixture';
import { withdrawalCopy } from '../../admin/withdrawalCopy';
import { payoutConfirmCopy } from '../../admin/payoutConfirmCopy';

test('a fresh review blocks stale checks but allows recording an existing transfer and its return', async ({ browser, request }) => {
  test.setTimeout(120000);
  const app = await isolatedApp({ seeded: true, client: true, env: payoutEnv, startupTimeoutMs: 90000 });
  const buyer = 'local_buyer_2', player = 'local_buyer_1';
  const transactionId = 'mock-purchase';
  const api = async (path: string, data: object, token = '') => {
    const res = await request.post(app.origin + path, { data, headers: {
      Authorization: 'Bearer ' + token, 'Idempotency-Key': randomUUID(),
    } });
    expect(res.ok(), path).toBe(true);
    return res.json();
  };
  const login = async (name: string) => (await api('/api/auth/login', {
    email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD,
  })).token;
  try {
    await app.restart({}, () => {
      const state = app.state();
      const ledger = createAssetLedgerService(state, () => {});
      state.rechargeOrders.push({ id: 'r', userId: buyer, transactionId, amount: 1, coins: 9000,
        packageId: 'p', paymentMethod: 'APPLE_PAY', status: 'SUCCESS', timestamp: Date.now() });
      ledger.recordRecharge({ userId: buyer, rechargeOrderId: 'r', amount: 9000, description: 'Test' });
      ledger.recordGiftSend({ senderUserId: buyer, recipientUserId: player, giftId: 'gift', coinAmount: 9000, diamondAmount: 7000 });
      writeFileSync(join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    const admin = await login('admin'), user = await login('buyer1');
    const withdraw = async () => (await api('/api/wallet/withdraw-requests', { ...confirmedPayout, diamondAmount: 3000 }, user)).id;
    const approved = await withdraw(), pending = await withdraw();
    await api('/api/admin/operations/withdrawals/' + approved + '/review', { decision: 'APPROVE' }, admin);
    const open = async (locale: keyof typeof payoutConfirmCopy) => {
      const page = await browser.newPage({ viewport: { width: locale === 'ar' ? 390 : 1280, height: 900 } });
      page.setDefaultTimeout(15000);
      await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, r => r.abort());
      await page.addInitScript(({ key, ui, token, locale }) => {
        localStorage.setItem(key, token);
        localStorage.setItem('le3eb_admin_locale', locale);
        sessionStorage.setItem(ui, '1');
      }, { key: BUSINESS_TOKEN_KEY, ui: BUSINESS_UI_AUTH_KEY, token: admin, locale });
      await page.goto(app.origin + '/admin#withdrawals');
      await page.getByRole('combobox', { name: withdrawalCopy[locale].statusFilter }).selectOption('');
      return page;
    };
    const page = await open('en');
    const copy = withdrawalCopy.en, after = payoutConfirmCopy.en;
    const row = page.locator('[data-withdrawal="' + approved + '"]');
    const button = (name: string) => row.getByRole('button', { name, exact: true });
    await button(copy.payoutOpen).click();
    await button(copy.precheck).click();
    await expect(row.locator('[data-precheck=ok]')).toBeVisible();
    const oldList = await open('en');
    const pendingRow = oldList.locator('[data-withdrawal="' + pending + '"]');
    await pendingRow.getByRole('button', { name: copy.approve, exact: true }).click();
    await api('/api/admin/finance/store-refunds', { transactionId, eventId: 'mock-event', channel: 'APPLE_PAY', executed: true, fullRefund: true }, admin);
    const staleApproval = oldList.waitForResponse(r => r.url().endsWith('/review'));
    await pendingRow.getByRole('button', { name: copy.confirmApprove, exact: true }).click();
    expect((await staleApproval).status()).toBe(409);
    await expect(pendingRow.getByRole('button', { name: copy.approve, exact: true })).toBeDisabled();
    await expect(pendingRow.locator('[data-manual-review]')).toHaveText(after.incomeReview);
    await oldList.close();
    const stale = page.waitForResponse(r => r.url().endsWith('/payout-check'));
    await button(copy.precheck).click();
    expect((await stale).status()).toBe(409);
    await expect(row.locator('[data-manual-review]')).toHaveText(after.incomeReview);
    await expect(row.locator('[data-account-detail]')).toHaveCount(0);
    await expect(page.locator('[data-withdrawal="' + pending + '"]').getByRole('button', { name: copy.approve, exact: true })).toBeDisabled();
    await expect(button(copy.payoutOpen)).toHaveCount(0);
    await button(after.pastTransfer).click();
    await expect(button(copy.precheck)).toBeDisabled();
    const ref = 'TEST-PAST-TRANSFER';
    await row.getByRole('textbox', { name: copy.orderRef }).fill(ref);
    await row.getByRole('checkbox', { name: copy.confirmPaid }).check();
    await expect(button(copy.markPaid)).toBeDisabled();
    await row.getByRole('checkbox', { name: after.pastConfirm }).check();
    await button(copy.markPaid).click();
    await button(copy.confirmMarkPaid).click();
    await expect(row).toHaveAttribute('data-status', 'IN_TRANSIT');
    await expect(row).not.toContainText(ref);
    await expect(row).not.toContainText(confirmedPayout.account.email);
    const check = () => {
      expect(app.state().diamondWallets[player]).toMatchObject({ balance: 0, frozenBalance: 7000 });
      expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
    };
    check();
    for (const lang of ['zh','tr','ar'] as const) {
      const other = await open(lang);
      const warning = other.locator('[data-withdrawal="' + approved + '"] [data-manual-review]');
      await expect(warning).toContainText(payoutConfirmCopy[lang].recall);
      await expect(warning).toContainText(payoutConfirmCopy[lang].stillHeld);
      if (lang === 'ar') expect(await warning.evaluate(el => getComputedStyle(el).direction)).toBe('rtl');
      await other.close();
    }
    await button(after.giveBack).click();
    const form = row.locator('[data-after-send=giveBack]');
    await form.getByRole('textbox', { name: after.reason }).fill('Confirmed return');
    await form.getByRole('textbox', { name: after.originalRef }).fill(ref);
    await form.getByRole('button', { name: after.giveBack, exact: true }).click();
    await expect(form.locator('[data-after-confirm]')).toContainText(after.stillHeld);
    await form.getByRole('button', { name: after.giveBackDo, exact: true }).click();
    await expect(row).toHaveAttribute('data-status', 'FAILED_RETURNED');
    check();
    await page.close();
  } finally { await app.stop(); }
});
