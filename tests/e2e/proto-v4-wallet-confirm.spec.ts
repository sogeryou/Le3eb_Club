import { expect as baseExpect, test, type Locator, type Page } from '@playwright/test';
import { messages } from '../../client/i18n/messages';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { diamondCopy } from '../../client/components/diamondCopy';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

// Prototype v4, group 3: Confirm Order, My Assets, History, and the exchange and withdraw sheets.
const expect = baseExpect.configure({ timeout: 15_000 });
const meTab = { en: 'Me', ar: 'أنا', tr: 'Profilim' };
const box = async (target: Locator) => (await target.boundingBox())!;
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('confirm order and the wallet pages follow prototype v4 in en, ar and tr at 360px', async ({ browser, request }) => {
  test.setTimeout(300_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
  try {
    const auth = async (account: string) => {
      const login = await request.post(app.origin + '/api/auth/login', { data: { email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
      return { Authorization: 'Bearer ' + (await login.json()).token };
    };
    const post = async (url: string, headers: Record<string, string>, data?: unknown) => {
      const response = await request.post(app.origin + url, { headers, data });
      expect(response.ok(), url + ' ' + response.status()).toBeTruthy();
      return response.json();
    };
    const buyer = await auth('buyer1'), companion = await auth('freefire');
    const policy = await (await request.get(app.origin + '/api/money/policy')).json();
    const recharge = await post('/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    await post('/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'proto-v4-' + recharge.id, receipt: 'sandbox-ok', status: 'SUCCESS' });

    const open = async (headers: Record<string, string>, locale: string) => {
      const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
      page.setDefaultTimeout(15_000);
      await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
      await page.addInitScript(({ token, key, loc }) => {
        localStorage.setItem(key, token);
        localStorage.setItem('le3eb_locale', loc);
      }, { token: headers.Authorization.slice(7), key: BUSINESS_TOKEN_KEY, loc: locale });
      await page.goto(app.origin);
      await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
      return page;
    };

    // One finished order, so the buyer has a payment and the companion has diamond income to list.
    const setup = await open(buyer, 'en');
    const proofImage = await setup.screenshot({ type: 'png' });
    await setup.close();
    const order = await post('/api/orders', buyer, { companionId: 'local_cp_freefire', quantity: 1 });
    for (const [action, who] of [['accept', companion], ['start', companion], ['start', buyer]] as const) await post(`/api/orders/${order.id}/${action}`, who);
    const proof = await request.post(`${app.origin}/api/orders/${order.id}/submit-completion`, { headers: { ...companion, 'Content-Type': 'image/png' }, data: proofImage });
    expect(proof.ok()).toBeTruthy();
    await post(`/api/orders/${order.id}/complete`, buyer, { proofId: (await proof.json()).completionProof.id });

    for (const locale of ['en', 'ar', 'tr'] as const) {
      const rtl = locale === 'ar';
      const s = (text: string, arabic?: string) => sourceCopy(locale, text, arabic);
      const m = messages[locale];
      const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();
      const title = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
      // The standard page top: a bare 44px arrow at the start edge, then the title.
      const standardBack = async (page: Page, name: string) => {
        const back = button(page, s('Back', 'رجوع'));
        await expect(title(page, name)).toBeVisible();
        await expect(back).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(back).toHaveCSS('border-top-width', '0px');
        const arrow = await box(back), heading = await box(title(page, name));
        expect(arrow.width).toBeGreaterThanOrEqual(44);
        expect(arrow.height).toBeGreaterThanOrEqual(44);
        if (rtl) expect(arrow.x).toBeGreaterThan(heading.x); else expect(arrow.x).toBeLessThan(heading.x);
        return back;
      };

      // Confirm Order: flat sections under the standard top, and a bottom bar that never sits on Final Price.
      const page = await open(buyer, locale);
      await page.getByRole('heading', { name: '[LOCAL] Free Fire Player', exact: true }).first().click();
      await button(page, s('Play', 'العب')).click();
      await standardBack(page, m['order.confirmTitle']);
      for (const key of ['order.serviceType', 'order.quantity', 'order.priceSummary'] as const) {
        await expect(page.getByRole('heading', { name: m[key], exact: true })).toBeVisible();
      }
      const confirm = button(page, s('Confirm order', 'تأكيد الطلب'));
      const finalPrice = page.getByText(m['order.finalPrice'], { exact: true });
      for (const name of [s('Decrease quantity', 'تقليل الكمية'), s('Increase quantity', 'زيادة الكمية')]) {
        const step = await box(button(page, name));
        expect(Math.min(step.width, step.height)).toBeGreaterThanOrEqual(44);
      }
      expect((await box(confirm)).height).toBeGreaterThanOrEqual(44);
      // Also on a short screen, scrolled to the end, the whole Final Price row stays above the bar.
      for (const height of [800, 520]) {
        await page.setViewportSize({ width: 360, height });
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await expect.poll(async () => { const row = await box(finalPrice); return row.y + row.height; }).toBeLessThanOrEqual((await box(confirm)).y);
        await fits(page);
      }
      await page.setViewportSize({ width: 360, height: 800 });
      await page.evaluate(() => window.scrollTo(0, 0));
      // The steps still work: one more unit, then the confirmation asks before any coins are held.
      await button(page, s('Increase quantity', 'زيادة الكمية')).click();
      await confirm.click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.getByRole('dialog').getByRole('button').first().click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      // Wallet and History for an ordinary user.
      await page.goto(app.origin);
      await button(page, meTab[locale]).click();
      await button(page, s('Wallet')).click();
      await standardBack(page, s('Wallet'));
      await expect(page.locator('[data-recharge-package]')).toHaveCount(6);
      await expect(page.getByText(s('Recharge Packages'), { exact: true })).toHaveCSS('text-transform', 'none');
      await fits(page);
      await button(page, s('History')).click();
      await standardBack(page, s('History'));
      const stamps = page.locator('time');
      await expect(stamps).toHaveCount(2);
      for (const text of await stamps.allTextContents()) {
        // Date first, then a 24-hour time, in Latin digits for every language.
        expect(text).toMatch(locale === 'en' ? /^[A-Z][a-z]{2} \d{1,2}, \d{4} \d{2}:\d{2}$/ : /\b\d{4} \d{2}:\d{2}$/);
      }
      await expect(page.locator('bdi[dir=ltr]').filter({ hasText: /^\+100$/ })).toHaveCount(1);
      await expect(page.locator('bdi[dir=ltr]').filter({ hasText: /^-\d+$/ })).toHaveCount(1);
      for (const name of [s('Transaction type'), s('Date Range')]) {
        const control = await box(button(page, name));
        expect(Math.min(control.width, control.height)).toBeGreaterThanOrEqual(44);
      }
      await fits(page);
      await page.close();

      // Companion: My Assets with Exchange as the main action, then the exchange and withdraw sheets.
      const player = await open(companion, locale);
      await button(player, meTab[locale]).click();
      await button(player, s('Wallet')).click();
      await standardBack(player, s('My Assets'));
      for (const name of [s('Coins'), s('Diamonds')]) expect((await box(button(player, name))).height).toBeGreaterThanOrEqual(44);
      await button(player, s('Diamonds')).click();
      await expect(button(player, s('Diamonds'))).toHaveAttribute('aria-pressed', 'true');
      const exchange = button(player, s('Exchange')), withdraw = button(player, s('Withdraw'));
      await expect(exchange.locator('svg.lucide-zap')).toBeVisible();
      await expect(withdraw.locator('svg')).toHaveCount(0);
      const main = await exchange.evaluate(el => getComputedStyle(el).backgroundColor);
      expect(main).not.toBe(await withdraw.evaluate(el => getComputedStyle(el).backgroundColor));
      expect(main).toBe(await player.evaluate(() => {
        const probe = document.body.appendChild(Object.assign(document.createElement('i'), { className: 'bg-brand' }));
        const color = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return color;
      }));
      const first = await box(exchange), second = await box(withdraw);
      expect(first.y).toBe(second.y);
      if (rtl) expect(first.x).toBeGreaterThan(second.x); else expect(first.x).toBeLessThan(second.x);
      expect(Math.min(first.height, second.height)).toBeGreaterThanOrEqual(44);
      await expect(player.getByText(s('Earning Tips'), { exact: true })).toHaveCSS('text-transform', 'none');
      await fits(player);

      // Each action opens its sheet over My Assets; closing it leaves the Diamonds tab as it was.
      for (const [action, heading] of [[exchange, diamondCopy[locale].exchangeTitle], [withdraw, diamondCopy[locale].withdrawTitle]] as const) {
        await action.click();
        const sheet = player.getByRole('dialog', { name: heading });
        await expect(sheet.getByRole('textbox', { name: diamondCopy[locale].amount })).toBeVisible();
        await fits(player);
        await sheet.getByRole('button', { name: diamondCopy[locale].close, exact: true }).click();
        await expect(sheet).toHaveCount(0);
        await expect(button(player, s('Diamonds'))).toHaveAttribute('aria-pressed', 'true');
      }

      // History keeps the Coins / Diamonds switch and lists the order income.
      await expect(exchange).toBeVisible();
      await button(player, s('History')).click();
      await standardBack(player, s('History'));
      await expect(button(player, s('Diamonds'))).toHaveAttribute('aria-pressed', 'true');
      await expect(player.locator('time')).toHaveCount(1);
      await expect(player.locator('bdi[dir=ltr]').filter({ hasText: /^\+\d+$/ })).toHaveCount(1);
      await button(player, s('Coins')).click();
      await expect(player.getByText(s('No transactions found'), { exact: true })).toBeVisible();
      await fits(player);
      await player.close();
    }
  } finally {
    await app.stop();
  }
});
