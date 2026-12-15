import { expect, test } from '@playwright/test';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';

test('migrates obsolete locales, honors saved choices and exposes only three accessible languages', async ({ browser }) => {
  test.setTimeout(90_000);
  const app = await isolatedApp({ seeded: false, client: true });
  const cases = [
    ['tr', 'en-US', 'tr'], ['ar', 'tr-TR', 'ar'], ['en', 'ar-SA', 'en'],
    ['zh-CN', 'tr-TR', 'en'], ['fr', 'ar-SA', 'en'], ['ru', 'tr-TR', 'en'],
    [null, 'tr-TR', 'tr'], [null, 'ar-SA', 'ar'],
    [null, 'zh-CN', 'en'], [null, 'fr-FR', 'en'], [null, 'ru-RU', 'en'],
  ] as const;
  const names = { en: 'Language', ar: 'اللغة', tr: 'Dil' };
  try {
    for (const [saved, browserLanguage, selected] of cases) {
      const context = await browser.newContext({ locale: browserLanguage });
      try {
        if (saved) await context.addInitScript(value => { if (window === window.top) localStorage.setItem('le3eb_locale', value); }, saved);
        const page = await context.newPage();
        await page.goto(app.origin);
        await expect(page.locator('html')).toHaveAttribute('lang', selected);
        await expect(page.locator('html')).toHaveAttribute('dir', selected === 'ar' ? 'rtl' : 'ltr');
        const picker = page.getByRole('combobox', { name: names[selected], exact: true });
        await expect(picker).toHaveValue(selected);
        await expect(picker.locator('option')).toHaveText(['العربية', 'English', 'Türkçe']);
        await expect.poll(() => page.evaluate(() => localStorage.getItem('le3eb_locale'))).toBe(selected);
        if (!saved && browserLanguage === 'tr-TR') {
          await picker.selectOption('ar');
          await page.reload();
          await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
          await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        }
      } finally { await context.close(); }
    }
  } finally { await app.stop(); }
});

test('separates companion and order-detail identifiers in every supported language', async ({ browser }) => {
  test.setTimeout(90_000);
  const app = await isolatedApp({ client: true });
  const context = await browser.newContext();
  const request = context.request;
  try {
    const login = await request.post(app.origin + '/api/auth/login', { data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
    expect(login.ok()).toBeTruthy();
    const { token } = await login.json();
    const headers = { Authorization: 'Bearer ' + token };
    const policy = await (await request.get(app.origin + '/api/money/policy')).json();
    const recharge = await request.post(app.origin + '/api/recharge/create', { headers, data: { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId } });
    expect(recharge.ok()).toBeTruthy();
    const { id } = await recharge.json();
    expect((await request.post(app.origin + '/api/recharge/verify', { headers, data: { orderId: id, transactionId: 'locale-label-fixture', receipt: 'sandbox-ok', status: 'SUCCESS' } })).ok()).toBeTruthy();
    const order = await request.post(app.origin + '/api/orders', { headers, data: { companionId: 'local_cp_pubg', quantity: 1 } });
    expect(order.ok()).toBeTruthy();
    const { id: orderId } = await order.json();
    // My orders lists an order once the companion has accepted it.
    const player = await request.post(app.origin + '/api/auth/login', { data: { email: 'pubg@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
    expect((await request.post(app.origin + '/api/orders/' + orderId + '/accept', { headers: { Authorization: 'Bearer ' + (await player.json()).token } })).ok()).toBeTruthy();
    for (const [locale, me, history, prefix] of [
      ['en', 'Me', 'Purchase History', 'ID:'], ['ar', 'أنا', 'سجل المشتريات', 'المعرّف:'], ['tr', 'Profilim', 'Satın Alma Geçmişi', 'Kimlik:'],
    ] as const) {
      const tab = await browser.newContext();
      try {
        await tab.addInitScript(({ locale, token }) => { localStorage.setItem('le3eb_locale', locale); localStorage.setItem('business_workbench_token', token); }, { locale, token });
        const page = await tab.newPage();
        await page.goto(app.origin);
        await page.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true }).first().click();
        await expect(page.locator('[data-id-label]').first()).toHaveText(prefix + ' local_cp');
        await page.goto(app.origin);
        await page.getByRole('button', { name: me, exact: true }).click();
        await page.getByRole('button', { name: history, exact: true }).click();
        await page.getByRole('button').filter({ hasText: 'PUBG Mobile' }).first().click();
        // The order page labels the companion's ID; the order's own ID is a plain detail row.
        await expect(page.locator('[data-id-label]')).toHaveText(prefix + ' local_cp_pubg');
        await expect(page.getByText(orderId, { exact: true })).toBeVisible();
      } finally { await tab.close(); }
    }
  } finally { await context.close(); await app.stop(); }
});
