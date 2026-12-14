/**
 * Screenshot evidence for frontend v4, batch 2 (docs/testing/frontend-v4/b2):
 * home, game page, filters, companion profile, reviews, edit profile.
 *
 * Runs against a disposable local backend (isolatedApp) with renamed local seed
 * accounts, at a 390px phone width, in English and Arabic (RTL).
 *
 *   pnpm exec playwright test -c scripts/frontend-v4/b2.playwright.config.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { createAssetLedgerService } from '../../backend/domain/assetLedger';
import { LOCAL_SEED_PASSWORD } from '../seed-local';
import { isolatedApp } from '../../tests/helpers/isolatedApp';

type Locale = 'en' | 'ar';
const LOCALES: Locale[] = ['en', 'ar'];
const outDir = path.resolve('docs/testing/frontend-v4/b2');
const browserLocale: Record<Locale, string> = { en: 'en-US', ar: 'ar-SA' };

const NAMES: Record<string, string> = {
  local_buyer_1: 'Layla Haddad',
  local_buyer_2: 'Omar Saleh',
  local_player_pubg: 'Yusuf Kaya',
  local_player_fc: 'Mert Demir',
  local_player_ff: 'Sara Nasser',
};

test('capture frontend v4 batch 2 screenshots', async ({ browser }) => {
  mkdirSync(outDir, { recursive: true });
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  const shot = async (page: Page, name: string, locale: Locale) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(outDir, `${name}-${locale}.png`), animations: 'disabled' });
  };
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

  try {
    const yusuf = await login('pubg@local.le3eb.invalid');
    const mert = await login('fc@local.le3eb.invalid');
    const admin = await login('admin@local.le3eb.invalid');
    await api('PUT', '/api/profile/me/playlinks/pubg', yusuf, { nickname: 'YusufK', rank: 'Conqueror', role: 'Support' });
    await api('PUT', '/api/profile/me/playlinks/fc', mert, { nickname: 'MertD' });
    await api('PATCH', '/api/profile/me', yusuf, { bio: 'Conqueror last 3 seasons. Calm comms, Arabic and English.' }).catch(() => undefined);

    // Three published banners per region, using the bundled game covers. The home page reads
    // banners without a session, so the region follows the browser language of each capture.
    for (const region of ['en', 'ar']) for (const [index, game] of ['pubg', 'fc', 'freefire'].entries()) {
      const body = new FormData();
      body.set('metadata', JSON.stringify({ region, title: `Banner ${index + 1}`, order: index + 1, target: { type: 'game', id: game }, startsAt: null, endsAt: null }));
      body.set('image', new Blob([new Uint8Array(readFileSync(`client/public/game-${game}.jpg`))], { type: 'image/jpeg' }), 'banner.jpg');
      const created = await fetch(app.origin + '/api/admin/home-banners', { method: 'POST', headers: { Authorization: 'Bearer ' + admin }, body });
      if (created.status !== 201) throw new Error('banner failed ' + created.status + ' ' + await created.text());
      await api('POST', `/api/admin/home-banners/${(await created.json()).id}/publication`, admin, { published: true });
    }

    // Normal names, a second service for Yusuf, completed orders and reviews.
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      const now = Date.now();
      for (const user of state.users) if (NAMES[user.id]) user.username = NAMES[user.id];
      const intro: Record<string, string> = {
        local_cp_pubg: 'Squad IGL. I call rotations and keep it chill.',
        local_cp_fc: 'Evening sessions, relaxed and friendly.',
        local_cp_freefire: 'Ranked pushes and casual rooms.',
      };
      const rate: Record<string, number> = { local_cp_pubg: 80, local_cp_fc: 30, local_cp_freefire: 65 };
      for (const companion of state.companions) {
        companion.intro = intro[companion.id] ?? companion.intro;
        companion.hourlyRate = rate[companion.id] ?? companion.hourlyRate;
      }
      const pubg = state.companions.find((companion: { id: string }) => companion.id === 'local_cp_pubg');
      pubg.services = [
        { id: 'local_cp_pubg', name: 'PUBG Mobile', unitPrice: 80, unit: 'hour' },
        { id: 'local_cp_pubg_ff', name: 'Free Fire', unitPrice: 60, unit: 'hour' },
      ];
      // Orders go through the asset ledger so the startup reconciliation accepts them.
      const ledger = createAssetLedgerService(state, () => {});
      const reviews: [string, string, string, number, string][] = [
        ['local_cp_pubg', 'local_buyer_1', 'local_player_pubg', 5, 'Great comms and very patient.'],
        ['local_cp_pubg', 'local_buyer_2', 'local_player_pubg', 5, 'We climbed two tiers in one evening.'],
        ['local_cp_pubg', 'local_buyer_1', 'local_player_pubg', 4, 'Good session, started a bit late.'],
        ['local_cp_fc', 'local_buyer_2', 'local_player_fc', 5, 'Calm and fun.'],
        ['local_cp_freefire', 'local_buyer_1', 'local_player_ff', 4, 'Fine, but the lobby was noisy.'],
      ];
      reviews.forEach(([companionId, buyerId, playerId, rating, content], index) => {
        const t = now - (index + 1) * 86_400_000;
        const orderId = `shot-order-${index}`;
        const rechargeId = `shot-recharge-${index}`;
        const price = rate[companionId];
        state.rechargeOrders.push({ id: rechargeId, transactionId: 'receipt-' + rechargeId, userId: buyerId, status: 'SUCCESS', coins: price,
          amount: price / 100, packageId: 'usd_' + price / 100, paymentMethod: 'APPLE_PAY', timestamp: t });
        ledger.recordRecharge({ userId: buyerId, amount: price, rechargeOrderId: rechargeId, description: 'Recharge', timestamp: t });
        state.orders.push({ id: orderId, userId: buyerId, companionId, serviceName: 'Service', quantity: 1, unitPrice: price,
          totalPrice: price, status: 'COMPLETED', createdAt: t + 1, settlementDone: true, settlementDiamonds: price });
        ledger.recordOrderComplete({ buyerUserId: buyerId, companionUserId: playerId, orderId, totalPrice: price, held: false, settlementDiamonds: price, timestamp: t + 2 });
        state.reviews.push({ id: `shot-review-${index}`, orderId, userId: buyerId, companionId, rating, content, status: 'APPROVED', createdAt: t + 3, updatedAt: t + 3 });
      });
      writeFileSync(file, JSON.stringify(state, null, 2));
    });
    const layla = await login('buyer1@local.le3eb.invalid');
    const yusufAgain = await login('pubg@local.le3eb.invalid');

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

    for (const locale of LOCALES) {
      const s = (text: string, arabic?: string, vars?: Record<string, string>) => sourceCopy(locale, text, arabic, vars);
      const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();

      // Buyer: home, search, game page, filters, companion profile, unfollow confirmation, reviews.
      {
        // Each language starts from the same state: not following the companion yet.
        await api('PUT', '/api/relationships', layla, { userId: 'local_player_pubg', action: 'unfollow' });
        const { context, page } = await open(browser, layla, locale);
        await expect(page.getByRole('heading', { name: 'Yusuf Kaya', exact: true })).toBeVisible();
        await expect(page.locator('[data-banner-track] img').first()).toBeVisible();
        await shot(page, '01-home', locale);

        await button(page, locale === 'ar' ? 'بحث' : 'Search').click();
        await expect(page.getByRole('textbox')).toBeFocused();
        await page.getByRole('textbox').fill('Yusuf');
        await shot(page, '02-search', locale);
        await button(page, s('Back', 'رجوع')).click();

        await page.getByText('PUBG Mobile', { exact: true }).first().click();
        await expect(page.getByRole('heading', { level: 1, name: 'PUBG Mobile' })).toBeVisible();
        await shot(page, '03-game', locale);

        await button(page, s('Filter', 'تصفية')).click();
        await button(page, s('Rating', 'التقييم')).click();
        await shot(page, '04-filters', locale);
        await button(page, s('Apply Filters', 'تطبيق الفلاتر')).click();

        await page.getByRole('heading', { name: 'Yusuf Kaya', exact: true }).click();
        await expect(page.getByRole('heading', { level: 1, name: 'Yusuf Kaya' })).toBeVisible();
        await expect(page.locator('[data-service-cards]')).toBeVisible();
        await shot(page, '05-profile', locale);

        await button(page, s('Follow', 'متابعة')).click();
        const following = button(page, s('Following', 'تتابعه'));
        await expect(following).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, 330));
        await shot(page, '06-profile-services', locale);
        await page.evaluate(() => window.scrollTo(0, 0));
        await following.click();
        await expect(page.getByRole('alertdialog')).toBeVisible();
        await shot(page, '07-unfollow-confirm', locale);
        await button(page, s('Cancel', 'إلغاء')).click();

        await page.evaluate(() => window.scrollTo(0, 400));
        await button(page, s('View All', 'عرض الكل')).click();
        await expect(page.getByRole('heading', { level: 1, name: s('All Reviews', 'كل التقييمات') })).toBeVisible();
        await shot(page, '08-reviews', locale);
        await context.close();
      }

      // Companion: own profile and edit profile with the country sheet.
      {
        const { context, page } = await open(browser, yusufAgain, locale);
        await button(page, locale === 'ar' ? 'أنا' : 'Me').click();
        await button(page, locale === 'ar' ? 'ملفي الشخصي' : 'My profile').click().catch(async () => {
          await page.getByRole('button', { name: /profile|الملف|ملفي/i }).first().click();
        });
        await expect(page.getByRole('heading', { level: 1, name: 'Yusuf Kaya' })).toBeVisible();
        await shot(page, '09-own-profile', locale);
        await button(page, s('Edit Profile', 'تعديل الملف الشخصي')).click();
        await expect(page.getByRole('textbox', { name: s('Nickname', 'الاسم المستعار') })).toBeVisible();
        await shot(page, '10-edit-profile', locale);
        await page.getByRole('button', { name: s('Country / Region', 'البلد أو المنطقة') }).click();
        await expect(page.getByRole('listbox')).toBeVisible();
        await shot(page, '11-country-sheet', locale);
        await context.close();
      }
    }
  } finally {
    await app.stop();
  }
});
