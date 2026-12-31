import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';
import { ADMIN_LOCALE_KEY, type AdminLocale } from '../../admin/adminLocale';
import { dashboardCopy } from '../../admin/dashboardCopy';
import { payoutConfirmCopy } from '../../admin/payoutConfirmCopy';
import { refundCopy } from '../../admin/refundCopy';
import { supportCopy } from '../../admin/supportCopy';
import { ADMIN_TEXTS } from '../../admin/text';
import { withdrawalCopy } from '../../admin/withdrawalCopy';
import { zhMessages } from '../../admin/zhMessages';
import { messages, type MessageKey } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * The console in Chinese, English, Arabic and Turkish, clicked through in a browser against a
 * real, disposable backend. A Chinese browser opens it in Chinese; the list in the header changes
 * the language of every page at once and the choice is kept in this browser; Arabic runs right to
 * left; a page holds one language only; times read 2026/12/13 21:04 and digits are 0–9 in all four.
 *
 * Set ADMIN_LANGUAGE_SCREENSHOTS=<dir> to also write screenshots of the main pages per language.
 */
const shotDir = process.env.ADMIN_LANGUAGE_SCREENSHOTS ? path.resolve(process.env.ADMIN_LANGUAGE_SCREENSHOTS) : null;
const NAV = ['dashboard', 'users', 'withdrawals', 'diamondPolicy', 'reports', 'tickets', 'data', 'companions', 'playerApplications',
  'orders', 'banners', 'reviews', 'risks', 'finance', 'agencies', 'refunds', 'audit'] as const;
const HAN = /[\u4e00-\u9fff]/;
let app: Awaited<ReturnType<typeof isolatedApp>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
});
test.afterAll(async () => { await app?.stop(); });

/** Every sentence of interface copy in one language: the console's own copy and the app messages it uses. */
function phrases(locale: AdminLocale): string[] {
  const out: string[] = [];
  const walk = (value: unknown) => {
    if (typeof value === 'string') out.push(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  [dashboardCopy, supportCopy, refundCopy, withdrawalCopy, payoutConfirmCopy].forEach(copy => walk(copy[locale]));
  const column = { en: 0, ar: 1, tr: 2 } as const;
  for (const [zh, forms] of Object.entries(ADMIN_TEXTS)) out.push(locale === 'zh' ? zh : forms[column[locale]]);
  for (const key of Object.keys(zhMessages) as MessageKey[]) out.push(locale === 'zh' ? zhMessages[key]! : messages[locale][key]);
  return out;
}
/** Copy of another language that would stand out on a page: whole phrases without a blank to fill, long enough not to be a name or a code. */
function foreign(locale: AdminLocale): string[] {
  const own = new Set(phrases(locale));
  const others = (['zh', 'en', 'ar', 'tr'] as const).filter(other => other !== locale).flatMap(phrases);
  return [...new Set(others)].filter(text => !own.has(text) && !text.includes('{') && (HAN.test(text) ? text.length >= 2 : /\s/.test(text) && text.length >= 9));
}

async function signIn(request: APIRequestContext, name: string): Promise<string> {
  const response = await request.post(app.origin + '/api/auth/login', { data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
  return (await response.json()).token as string;
}
async function api(request: APIRequestContext, method: 'GET' | 'POST', url: string, token: string, data?: object) {
  const response = await request.fetch(app.origin + url, { method, data, headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': randomUUID() } });
  expect(response.status(), `${method} ${url}`).toBeLessThan(300);
  return response.json();
}
async function openAdmin(browser: Browser, token: string, browserLanguage: string, saved: Record<string, string> = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: browserLanguage });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(({ value, key, uiKey, stored }) => {
    if (sessionStorage.getItem(uiKey)) return;
    localStorage.setItem(key, value);
    sessionStorage.setItem(uiKey, '1');
    for (const [name, text] of Object.entries(stored)) localStorage.setItem(name, text);
  }, { value: token, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY, stored: saved });
  await page.goto(app.origin + '/admin');
  await expect(page.getByRole('navigation').getByRole('button').first()).toBeVisible();
  return { page, context };
}
const navLabel = (locale: AdminLocale, id: (typeof NAV)[number]) => {
  const key = (id === 'agencies' ? 'agency.admin.title' : `admin.nav.${id}`) as MessageKey;
  return locale === 'zh' ? zhMessages[key]! : messages[locale][key];
};

test('the console speaks one of four languages at a time, keeps the choice, and formats times and numbers one way', async ({ browser, request }) => {
  test.setTimeout(600_000);
  const admin = await signIn(request, 'admin');
  const [buyer, other, player] = await Promise.all(['buyer1', 'buyer2', 'pubg'].map(name => signIn(request, name)));
  // Something to read on the lists: a reviewed order, a ticket, a withdrawal-free ledger, a logged action.
  const policy = await (await request.get(app.origin + '/api/money/policy')).json();
  const recharge = await api(request, 'POST', '/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
  await api(request, 'POST', '/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'language-test', receipt: 'sandbox-ok', status: 'SUCCESS' });
  const order = await api(request, 'POST', '/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
  await api(request, 'POST', `/api/orders/${order.id}/accept`, player);
  await api(request, 'POST', `/api/orders/${order.id}/start`, player);
  await api(request, 'POST', `/api/orders/${order.id}/start`, buyer);
  await api(request, 'POST', `/api/orders/${order.id}/complete`, buyer);
  await api(request, 'POST', '/api/reviews', buyer, { orderId: order.id, rating: 5, content: 'Friendly and on time' });
  await api(request, 'POST', '/api/tickets', other, { subject: 'RECHARGE', body: 'My recharge did not arrive.' });
  await api(request, 'POST', '/api/admin/users/local_content_admin/role-template', admin, { roleTemplate: 'CONTENT_ADMIN' });

  // A Chinese browser with nothing saved opens the console in Chinese.
  const { page, context } = await openAdmin(browser, admin, 'zh-CN');
  const html = page.locator('html');
  const picker = page.locator('[data-admin-language]');
  await expect(picker).toHaveValue('zh');
  await expect(picker.locator('option')).toHaveText(['中文', 'English', 'العربية', 'Türkçe']);

  for (const locale of ['zh', 'en', 'ar', 'tr'] as const) {
    await page.getByRole('navigation').getByRole('button').first().click();
    await picker.selectOption(locale);
    await expect(html).toHaveAttribute('lang', locale === 'zh' ? 'zh-Hans' : locale);
    await expect(html).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    expect(await page.evaluate(key => localStorage.getItem(key), ADMIN_LOCALE_KEY)).toBe(locale);
    const nav = page.getByRole('navigation');
    await expect(nav.getByRole('button')).toHaveText(NAV.map(id => navLabel(locale, id)));
    const unwanted = foreign(locale);

    for (const id of NAV) {
      await nav.getByRole('button', { name: navLabel(locale, id), exact: true }).click();
      await page.waitForLoadState('networkidle');
      if (id === 'users') {
        await page.locator('[data-user-row="local_buyer_1"]').getByRole('button').click();
        await expect(page.getByRole('dialog').locator('[data-user-form]')).toHaveCount(4);
      }
      if (id === 'tickets') await page.locator('[data-ticket]').first().click();
      if (id === 'audit') await expect(page.locator('[data-admin-row]').first()).toContainText(/\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}/);
      // What the page says, without the language list itself and the lines shown exactly as they were stored.
      const text = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-stored-text], [data-admin-language]')]
        .reduce((all, node) => all.replace(node.innerText, ''), document.body.innerText));
      // One language on the page: no phrase of another language's interface copy, and Chinese characters only in Chinese.
      expect(unwanted.filter(phrase => text.includes(phrase)), `${locale} ${id}: copy of another language`).toEqual([]);
      if (locale !== 'zh') expect(text.match(/[\u4e00-\u9fff]+/g) ?? [], `${locale} ${id}: Chinese text`).toEqual([]);
      // Digits are 0–9 in every language, and a time never takes a locale's own form.
      expect(text.match(/[\u0660-\u0669\u06f0-\u06f9]/g) ?? [], `${locale} ${id}: digits`).toEqual([]);
      expect(text.match(/\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}:\d{2}:\d{2}|\b[AP]M\b|上午|下午/g) ?? [], `${locale} ${id}: time form`).toEqual([]);
      if (shotDir && ['dashboard', 'users', 'withdrawals', 'reports', 'tickets', 'data', 'companions', 'orders', 'finance', 'refunds', 'audit'].includes(id)) {
        mkdirSync(shotDir, { recursive: true });
        await page.mouse.move(0, 0);
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(shotDir, `${locale}-${String(NAV.indexOf(id) + 1).padStart(2, '0')}-${id}.png`), fullPage: true });
      }
      if (id === 'users') await page.getByRole('dialog').getByRole('button').first().click();
    }
  }

  // The choice is kept in this browser: after a reload the console is still in the last language.
  await page.reload();
  await expect(page.locator('[data-admin-language]')).toHaveValue('tr');
  await expect(page.getByRole('navigation').getByRole('button').first()).toHaveText(navLabel('tr', 'dashboard'));
  await context.close();

  // Without a saved choice a browser that is not Chinese gets the app's language, and a saved choice wins over the browser.
  const arabic = await openAdmin(browser, admin, 'ar-SA');
  await expect(arabic.page.locator('[data-admin-language]')).toHaveValue('ar');
  await expect(arabic.page.locator('html')).toHaveAttribute('dir', 'rtl');
  await arabic.context.close();
  const saved = await openAdmin(browser, admin, 'zh-CN', { [ADMIN_LOCALE_KEY]: 'en' });
  await expect(saved.page.locator('[data-admin-language]')).toHaveValue('en');
  await expect(saved.page.getByRole('navigation').getByRole('button').first()).toHaveText(messages.en['admin.nav.dashboard']);
  await saved.context.close();
});
