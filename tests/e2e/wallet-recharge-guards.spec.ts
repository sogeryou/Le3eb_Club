import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { accountDeletionCopy } from '../../client/components/accountDeletionCopy';
import { rechargeCopy } from '../../client/components/rechargeCopy';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

// Fixes from the browser QA of redesign v4, batch 5 (PR #63).
type Locale = 'en' | 'ar' | 'tr';
const meTab = { en: 'Me', ar: 'أنا', tr: 'Profilim' };
const myReports = { en: 'My reports', ar: 'بلاغاتي', tr: 'Şikâyetlerim' };

const login = async (request: APIRequestContext, origin: string, account: string) => (await (await request.post(origin + '/api/auth/login', {
  data: { email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
})).json()).token as string;

async function open(browser: Browser, origin: string, token: string, locale: Locale) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(15_000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(({ token, key, loc }) => {
    localStorage.setItem(key, token);
    localStorage.setItem('le3eb_locale', loc);
  }, { token, key: BUSINESS_TOKEN_KEY, loc: locale });
  await page.goto(origin);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  return page;
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();
const size = async (page: Page, name: string) => (await button(page, name).boundingBox())!;

test('recharge closed: coin packs are greyed out and cannot be tapped in en, ar and tr', async ({ browser, request }) => {
  test.setTimeout(240_000);
  // Any provider but the sandbox closes recharge, which is what production answers.
  const app = await isolatedApp({ client: true, startupTimeoutMs: 120_000, env: { PAYMENT_PROVIDER: 'appstore' } });
  try {
    const token = await login(request, app.origin, 'buyer1');
    expect((await (await request.get(app.origin + '/api/money/policy')).json()).rechargeMode).toBe('unavailable');
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const page = await open(browser, app.origin, token, locale);
      const recharges: string[] = [];
      page.on('request', req => { if (req.url().includes('/api/recharge/')) recharges.push(req.url()); });
      await button(page, meTab[locale]).click();
      await button(page, sourceCopy(locale, 'Wallet')).click();
      const packs = page.locator('[data-recharge-package]');
      await expect(packs).toHaveCount(6);
      await expect(page.getByText(rechargeCopy[locale].closed, { exact: true })).toBeVisible();
      for (const pack of await packs.all()) {
        await expect(pack).toBeDisabled();
        // Visibly greyed out, not just inert. (Retried: the style fades in once the money policy has loaded.)
        await expect(pack).toHaveCSS('opacity', '0.4');
        await expect(pack).toHaveCSS('filter', /grayscale/);
        await expect(pack).toHaveCSS('cursor', 'not-allowed');
      }
      await packs.first().click({ force: true });
      await packs.first().evaluate((el: HTMLElement) => { el.click(); el.click(); });
      await page.waitForTimeout(500);
      expect(recharges).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      if (process.env.B5_FIX_SHOTS) await page.screenshot({ path: `${process.env.B5_FIX_SHOTS}/closed-wallet-${locale}.png`, animations: 'disabled' });
      await page.close();
    }
  } finally {
    await app.stop();
  }
});

test('wallet recharges once per tap, speaks the user\'s language on failure, and keeps tap targets at 44px', async ({ browser, request }) => {
  test.setTimeout(420_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
  try {
    const policyId = (await (await request.get(app.origin + '/api/money/policy')).json()).policyId as string;
    // Companion accounts: their wallet also has the Coins / Diamonds switch. One account per language,
    // because the fourth recharge in five minutes puts the account on a risk hold.
    for (const [locale, account] of [['en', 'pubg'], ['ar', 'fc'], ['tr', 'freefire']] as const) {
      const s = (text: string, arabic?: string) => sourceCopy(locale, text, arabic);
      const copy = rechargeCopy[locale];
      const token = await login(request, app.origin, account);
      const headers = { Authorization: 'Bearer ' + token };
      const balance = async () => (await (await request.get(app.origin + '/api/wallet/balance', { headers })).json()).balance as number;
      const shot = async (name: string) => {
        if (process.env.B5_FIX_SHOTS) await page.screenshot({ path: `${process.env.B5_FIX_SHOTS}/${name}-${locale}.png`, animations: 'disabled' });
      };
      const page = await open(browser, app.origin, token, locale);
      const creates: string[] = [];
      page.on('request', req => { if (req.url().endsWith('/api/recharge/create')) creates.push(req.url()); });
      const toast = (text: string) => page.getByRole('status').filter({ hasText: text });
      const overlay = page.getByText(s('Processing Payment'), { exact: true });

      // Me: the follower / following counters are full-size tap targets even with a one-digit count.
      await button(page, meTab[locale]).click();
      const counters = page.locator('button:has(> strong)');
      await expect(counters).toHaveCount(2);
      for (const counter of await counters.all()) {
        const box = (await counter.boundingBox())!;
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      }
      await shot('me');

      // Wallet: the Coins / Diamonds switch, on the wallet and in its history.
      await button(page, s('Wallet')).click();
      const packs = page.locator('[data-recharge-package]');
      await expect(packs).toHaveCount(6);
      for (const tab of ['Coins', 'Diamonds']) expect((await size(page, s(tab))).height).toBeGreaterThanOrEqual(44);
      await shot('wallet-tabs');
      await button(page, s('History')).click();
      for (const tab of ['Coins', 'Diamonds']) expect((await size(page, s(tab))).height).toBeGreaterThanOrEqual(44);
      await button(page, s('Back', 'رجوع')).click();

      // Two taps in the same instant start one recharge.
      const before = await balance();
      const pack = page.locator('[data-recharge-package="usd_1"]');
      const verified = page.waitForResponse(res => res.url().endsWith('/api/recharge/verify'));
      await pack.evaluate((el: HTMLElement) => { el.click(); el.click(); });
      await expect(pack).toBeDisabled();
      expect((await verified).ok()).toBeTruthy();
      await expect(overlay).toHaveCount(0);
      await expect(pack).toBeEnabled();
      expect(creates).toHaveLength(1);
      expect(await balance()).toBe(before + 100);

      // A failed request says so in the user's language, never the browser's "Failed to fetch".
      await page.route('**/api/recharge/create', route => route.abort());
      await pack.click();
      await expect(toast(copy.failed)).toBeVisible();
      await expect(page.locator('body')).not.toContainText('Failed to fetch');
      await shot('recharge-failed');
      await page.unroute('**/api/recharge/create');
      await expect(toast(copy.failed)).toHaveCount(0);
      await expect(pack).toBeEnabled();
      expect(await balance()).toBe(before + 100);

      // The risk hold after frequent recharges is announced in the user's language too.
      for (let i = 0; i < 3; i++) {
        const order = await (await request.post(app.origin + '/api/recharge/create', { headers, data: { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId } })).json();
        expect((await (await request.post(app.origin + '/api/recharge/verify', {
          headers, data: { orderId: order.id, transactionId: 'guard-' + randomUUID(), status: 'SUCCESS' },
        })).json()).status).toBe('SUCCESS');
      }
      await pack.click();
      await expect(toast(copy.held)).toBeVisible();
      await shot('recharge-held');
      expect(await balance()).toBe(before + 400);
      await expect(packs).toHaveCount(6);
      await expect(toast(copy.held)).toHaveCount(0);
      await button(page, s('Back', 'رجوع')).click();

      // My reports: with a long list the Close button is on screen without scrolling.
      await page.route('**/api/moderation/reports', route => route.request().method() !== 'GET' ? route.continue() : route.fulfill({ json: Array.from({ length: 30 }, (_, i) => ({
        id: 'report-' + i, targetType: 'COMMUNITY_POST', targetId: 'post-' + i, reason: 'SPAM', status: 'PENDING', createdAt: Date.now() - i * 60_000, resolvedAt: null,
      })) }));
      await button(page, s('Settings')).click();
      await button(page, myReports[locale]).click();
      const dialog = page.getByRole('dialog', { name: myReports[locale] });
      await expect(dialog.getByRole('listitem')).toHaveCount(30);
      const close = dialog.getByRole('button', { name: s('Close', 'إغلاق'), exact: true });
      await expect(close).toBeInViewport({ ratio: 1 });
      expect(await dialog.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
      expect(await dialog.getByRole('list').evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(100);
      await dialog.getByRole('listitem').last().scrollIntoViewIfNeeded();
      await expect(close).toBeInViewport({ ratio: 1 });
      await shot('my-reports-long');
      await close.click();
      await expect(dialog).toHaveCount(0);

      // Account deletion: a one-line confirmation row is still 44px tall.
      await button(page, accountDeletionCopy(locale).title).click();
      const confirmations = page.locator('label:has(input[type="checkbox"])');
      await expect(confirmations.first()).toBeVisible();
      for (const row of await confirmations.all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await shot('deletion');
      await page.close();
    }
  } finally {
    await app.stop();
  }
});
