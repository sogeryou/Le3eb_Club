import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { accountDeletionCopy } from '../../client/components/accountDeletionCopy';
import { messages } from '../../client/i18n/messages';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

// Redesign v4, batch 5: wallet, Me, settings, account deletion and order confirmation.
const meTab = { en: 'Me', ar: 'أنا', tr: 'Profilim' };
const myReports = { en: 'My reports', ar: 'بلاغاتي', tr: 'Şikâyetlerim' };
const diamondBalance = { en: 'Diamond balance', ar: 'رصيد الألماس', tr: 'Elmas bakiyesi' };

for (const locale of ['en', 'ar', 'tr'] as const) {
  test(`wallet, settings, deletion and checkout follow the v4 layout in ${locale} at 390px`, async ({ browser, request }) => {
    test.setTimeout(180_000);
    const app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
    try {
      const login = async (account: string) => (await (await request.post(app.origin + '/api/auth/login', {
        data: { email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
      })).json()).token as string;
      const buyer = await login('buyer1');
      const author = await login('buyer2');
      // One submitted report, so "My reports" has a row to show.
      const form = new FormData();
      form.set('metadata', JSON.stringify({ clientId: randomUUID(), content: 'Cheap coins, message me', gameId: 'pubg' }));
      const posted = await fetch(app.origin + '/api/community/posts', { method: 'POST', headers: { Authorization: 'Bearer ' + author }, body: form });
      expect(posted.status).toBe(201);
      const reported = await request.post(`${app.origin}/api/community/posts/${(await posted.json()).id}/report`, {
        headers: { Authorization: 'Bearer ' + buyer }, data: { reason: 'SPAM' },
      });
      expect(reported.ok()).toBeTruthy();
      // And a later report against a player: "My reports" lists every kind of report, not only community ones.
      const playerReport = await request.post(app.origin + '/api/moderation/reports', {
        headers: { Authorization: 'Bearer ' + buyer }, data: { targetType: 'COMPANION', targetId: 'local_cp_pubg', reason: 'Did not show up' },
      });
      expect(playerReport.ok()).toBeTruthy();

      const s = (text: string, arabic?: string) => sourceCopy(locale, text, arabic);
      const m = messages[locale];
      const d = accountDeletionCopy(locale);
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      page.setDefaultTimeout(15_000);
      await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
      await page.addInitScript(({ token, key, loc }) => {
        localStorage.setItem(key, token);
        localStorage.setItem('le3eb_locale', loc);
      }, { token: buyer, key: BUSINESS_TOKEN_KEY, loc: locale });
      await page.goto(app.origin);
      await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
      const button = (name: string) => page.getByRole('button', { name, exact: true }).first();
      const back = () => button(s('Back', 'رجوع')).click();

      // Order confirmation: Subtotal and Final Price only; coupons are switched off, so there is no coupon row.
      await page.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true }).first().click();
      await button(s('Play')).click();
      await expect(page.getByRole('heading', { name: m['order.priceSummary'] })).toBeVisible();
      for (const key of ['order.subtotal', 'order.finalPrice'] as const) {
        await expect(page.getByText(m[key], { exact: true })).toBeVisible();
      }
      await expect(page.getByText(m['order.discount'], { exact: true })).toHaveCount(0);
      await expect(page.getByText(m['order.coupon'], { exact: true })).toHaveCount(0);
      await expect(page.getByText(m['order.noCoupons'], { exact: true })).toHaveCount(0);
      if (process.env.QA_CAPTURE) await page.screenshot({ path: `qa-artifacts/coupon-hidden/order-confirm-${locale}.png`, animations: 'disabled' });
      await page.goto(app.origin);

      // Me: the Settings row draws the standard gear.
      await button(meTab[locale]).click();
      const settingsRow = button(s('Settings'));
      await expect(settingsRow.locator('svg.lucide-gear')).toBeVisible();
      expect((await settingsRow.boundingBox())!.height).toBeGreaterThanOrEqual(44);

      // Wallet: the number without the "Available coins" caption, and coin packs right on the page.
      await button(s('Wallet')).click();
      const packs = page.locator('[data-recharge-package]');
      await expect(packs).toHaveCount(6);
      await expect(page.getByText(s('Available coins', 'العملات المتاحة'), { exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: s('Recharge Coins'), exact: true })).toHaveCount(0);
      const before = (await (await request.get(app.origin + '/api/wallet/balance', { headers: { Authorization: 'Bearer ' + buyer } })).json()).balance;
      const verified = page.waitForResponse(res => res.url().endsWith('/api/recharge/verify') && res.request().method() === 'POST');
      await page.locator('[data-recharge-package="usd_1"]').click();
      expect((await verified).ok()).toBeTruthy();
      await expect.poll(async () => (await (await request.get(app.origin + '/api/wallet/balance', {
        headers: { Authorization: 'Bearer ' + buyer },
      })).json()).balance).toBe(before + 100);
      // Still on the wallet page after paying: there is no separate recharge page to return from.
      await expect(packs).toHaveCount(6);
      await back();

      // Me: "My reports" sits between Blacklist and Feedback and opens the report list.
      const rows = page.getByRole('button').filter({ hasText: new RegExp(`^(${[s('Blacklist'), myReports[locale], s('Feedback')].join('|')})$`) });
      await expect(rows).toHaveText([s('Blacklist'), myReports[locale], s('Feedback')]);
      await expect(rows.nth(1)).toHaveText(myReports[locale]);
      expect((await rows.nth(1).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const reportsRead = page.waitForRequest(req => req.method() === 'GET' && new URL(req.url()).pathname === '/api/moderation/reports');
      await rows.nth(1).click();
      await reportsRead;
      const dialog = page.getByRole('dialog', { name: myReports[locale] });
      // Newest first: the report against the player, then the reported post.
      await expect(dialog.getByRole('listitem')).toHaveCount(2);
      await expect(dialog.getByRole('listitem').first()).toContainText(s('Player', 'لاعب'));
      await expect(dialog.getByRole('listitem').last()).toContainText(s('Post', 'منشور'));
      for (const item of await dialog.getByRole('listitem').all()) await expect(item).toContainText(s('Pending', 'قيد المراجعة'));
      await dialog.getByRole('button', { name: s('Close', 'إغلاق'), exact: true }).click();
      await expect(dialog).toHaveCount(0);

      // Settings no longer lists it: Notifications is followed directly by Clear Cache.
      await button(s('Settings')).click();
      const general = page.getByRole('button').filter({ hasText: new RegExp(`^(${[s('Notifications'), myReports[locale], s('Clear Cache')].join('|')})`) });
      await expect(general).toHaveCount(2);
      await expect(general.first()).toHaveText(s('Notifications'));
      await expect(page.getByRole('button', { name: myReports[locale], exact: true })).toHaveCount(0);

      // Account deletion: one coin total and the diamond balance.
      await button(d.title).click();
      const terms = page.locator('dl dt');
      await expect(terms).toHaveText([d.balance, diamondBalance[locale]]);
      await expect(page.locator('dl dd').first().locator('bdi[dir="ltr"]')).toHaveText((before + 100).toLocaleString('en'));
      await expect(page.locator('dl dd').nth(1)).toHaveText('0');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await page.close();
    } finally {
      await app.stop();
    }
  });
}
