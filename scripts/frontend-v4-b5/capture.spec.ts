/**
 * Screenshot evidence for redesign v4, batch 5 (docs/testing/frontend-v4-b5):
 * Me, wallet (open and with recharge closed), settings, My reports, account deletion and order confirmation,
 * at a 390px phone width in English, Arabic (RTL) and Turkish.
 *
 *   pnpm exec playwright test -c scripts/frontend-v4-b5/playwright.config.ts
 *
 * Runs against a disposable local backend (isolatedApp) with renamed local seed accounts.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { accountDeletionCopy } from '../../client/components/accountDeletionCopy';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { isolatedApp } from '../../tests/helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../seed-local';

type Locale = 'en' | 'ar' | 'tr';
const LOCALES: Locale[] = ['en', 'ar', 'tr'];
const outDir = path.resolve('docs/testing/frontend-v4-b5');
const NAMES: Record<string, string> = {
  local_buyer_1: 'Layla Haddad', local_buyer_2: 'Omar Saleh', local_player_pubg: 'Yusuf Kaya',
  local_player_fc: 'Mert Demir', local_player_ff: 'Sara Nasser',
};
const meTab: Record<Locale, string> = { en: 'Me', ar: 'أنا', tr: 'Profilim' };
const myReports: Record<Locale, string> = { en: 'My reports', ar: 'بلاغاتي', tr: 'Şikâyetlerim' };
const browserLocale: Record<Locale, string> = { en: 'en-US', ar: 'ar-SA', tr: 'tr-TR' };

test('capture batch 5 screenshots', async ({ browser }) => {
  test.setTimeout(900_000);
  mkdirSync(outDir, { recursive: true });
  const app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
  const api = async (method: string, url: string, token?: string, body?: unknown) => {
    const res = await fetch(app.origin + url, {
      method,
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${text}`);
    return text ? JSON.parse(text) : undefined;
  };
  const login = async (email: string) => (await api('POST', '/api/auth/login', undefined, { email, password: LOCAL_SEED_PASSWORD })).token as string;
  const recharge = async (token: string, packageId: string) => {
    const policy = await api('GET', '/api/money/policy');
    const order = await api('POST', '/api/recharge/create', token, { packageId, paymentMethod: 'APPLE_PAY', policyId: policy.policyId });
    await api('POST', '/api/recharge/verify', token, { orderId: order.id, transactionId: 'shot-' + randomUUID(), receipt: 'sandbox-ok', status: 'SUCCESS' });
  };
  const shot = async (page: Page, name: string, locale: Locale, fullPage = false) => {
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, `${name}-${locale}.png`), animations: 'disabled', fullPage });
  };

  try {
    let layla = await login('buyer1@local.le3eb.invalid');
    let yusuf = await login('pubg@local.le3eb.invalid');
    const omar = await login('buyer2@local.le3eb.invalid');

    // Layla: 1,000 coins, one finished order with Yusuf and two submitted reports.
    await recharge(layla, 'usd_10');
    await recharge(yusuf, 'usd_5');
    const order = await api('POST', '/api/orders', layla, { companionId: 'local_cp_pubg', quantity: 2 }) as { id: string };
    for (const [action, token] of [['accept', yusuf], ['start', yusuf], ['start', layla], ['complete', layla]] as const) {
      await api('POST', `/api/orders/${order.id}/${action}`, token);
    }
    const post = async (token: string, content: string) => {
      const form = new FormData();
      form.set('metadata', JSON.stringify({ clientId: randomUUID(), content, gameId: 'pubg' }));
      const res = await fetch(app.origin + '/api/community/posts', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form });
      if (res.status !== 201) throw new Error('post failed ' + res.status + ' ' + await res.text());
      return res.json() as Promise<{ id: string }>;
    };
    const spam = await post(omar, 'Cheap coins, message me for the link');
    const commented = await api('POST', `/api/community/posts/${spam.id}/comments`, omar, { clientId: randomUUID(), content: 'Link in my bio' });
    const commentId = JSON.stringify(commented).match(/"id":"([^"]+)"[^{}]*"content":"Link in my bio"|"content":"Link in my bio"[^{}]*"id":"([^"]+)"/);
    await api('POST', `/api/community/posts/${spam.id}/report`, layla, { reason: 'SPAM' });
    if (commentId) await api('POST', `/api/community/posts/${spam.id}/comments/${commentId[1] ?? commentId[2]}/report`, layla, { reason: 'SPAM' });

    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      for (const user of state.users) if (NAMES[user.id]) user.username = NAMES[user.id];
      for (const companion of state.companions) companion.intro = 'Friendly duo partner, available most evenings.';
      const first = state.moderationReports.find((row: { targetType: string }) => row.targetType === 'COMMUNITY_POST');
      if (first) first.status = 'RESOLVED';
      writeFileSync(file, JSON.stringify(state, null, 2));
    });
    layla = await login('buyer1@local.le3eb.invalid');
    yusuf = await login('pubg@local.le3eb.invalid');

    const open = async (b: Browser, token: string, locale: Locale) => {
      const context = await b.newContext({ viewport: { width: 390, height: 844 }, locale: browserLocale[locale] });
      await context.addInitScript(({ authToken, key, loc }) => {
        localStorage.setItem(key, authToken);
        localStorage.setItem('le3eb_locale', loc);
      }, { authToken: token, key: BUSINESS_TOKEN_KEY, loc: locale });
      const page = await context.newPage();
      page.setDefaultTimeout(30_000);
      await page.goto(app.origin);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      return { context, page };
    };
    const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();

    for (const locale of LOCALES) {
      const s = (text: string, arabic?: string) => sourceCopy(locale, text, arabic);
      const d = accountDeletionCopy(locale);

      // Me (gear on the Settings row) and wallet (number only, coin packs on the page).
      {
        const { context, page } = await open(browser, layla, locale);
        await button(page, meTab[locale]).click();
        await expect(button(page, s('Settings')).locator('svg.lucide-gear')).toBeVisible();
        await shot(page, '01-me', locale, true);
        await button(page, s('Wallet')).click();
        await expect(page.locator('[data-recharge-package]')).toHaveCount(6);
        await shot(page, '02-wallet', locale, true);
        await context.close();
      }

      // Settings with the My reports row, and the report list it opens.
      {
        const { context, page } = await open(browser, layla, locale);
        await button(page, meTab[locale]).click();
        await button(page, s('Settings')).click();
        await expect(button(page, myReports[locale])).toBeVisible();
        await shot(page, '03-settings', locale, true);
        await button(page, myReports[locale]).click();
        await expect(page.getByRole('dialog', { name: myReports[locale] }).getByRole('listitem').first()).toBeVisible();
        await shot(page, '04-my-reports', locale);
        await page.getByRole('dialog').getByRole('button', { name: s('Close', 'إغلاق'), exact: true }).click();
        // A long list: it scrolls inside the dialog and Close stays on screen.
        await page.route('**/api/moderation/reports', route => route.fulfill({ json: Array.from({ length: 30 }, (_, i) => ({
          id: 'report-' + i, targetType: (['COMMUNITY_POST', 'COMMUNITY_COMMENT', 'USER'] as const)[i % 3], targetId: 'target-' + i,
          reason: 'SPAM', status: (['PENDING', 'RESOLVED', 'DISMISSED'] as const)[i % 3], createdAt: Date.now() - (i + 1) * 3_600_000,
        })) }));
        await button(page, myReports[locale]).click();
        await expect(page.getByRole('dialog', { name: myReports[locale] }).getByRole('listitem')).toHaveCount(30);
        await shot(page, '08-my-reports-long', locale);
        await context.close();
      }

      // Account deletion: one coin total and the diamond balance (Yusuf holds both).
      {
        const { context, page } = await open(browser, yusuf, locale);
        await button(page, meTab[locale]).click();
        await button(page, s('Settings')).click();
        await button(page, d.title).click();
        await expect(page.locator('dl dd').first()).not.toHaveText('…');
        await shot(page, '05-account-deletion', locale);
        await context.close();
      }

      // Order confirmation without the Discount line.
      {
        const { context, page } = await open(browser, layla, locale);
        await page.getByRole('heading', { name: NAMES.local_player_pubg, exact: true }).first().click();
        await button(page, s('Play')).click();
        await page.waitForTimeout(600);
        await shot(page, '06-order-confirm', locale, true);
        await context.close();
      }
    }

    // Recharge closed, which is what production answers: the coin packs are greyed out.
    await app.restart({ PAYMENT_PROVIDER: 'appstore' });
    layla = await login('buyer1@local.le3eb.invalid');
    for (const locale of LOCALES) {
      const { context, page } = await open(browser, layla, locale);
      await button(page, meTab[locale]).click();
      await button(page, sourceCopy(locale, 'Wallet')).click();
      await expect(page.locator('[data-recharge-package]').first()).toHaveCSS('opacity', '0.4');
      await shot(page, '07-wallet-recharge-closed', locale, true);
      await context.close();
    }
  } finally {
    await app.stop();
  }
});
