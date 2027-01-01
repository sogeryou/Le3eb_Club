import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';

const titles = { ar: 'Arabic region banner', en: 'International region banner' } as const;

test('a signed-in account sees the home banners of its own region, whatever the browser language, also after another account signs in', async ({ browser }) => {
  test.setTimeout(180_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 45000 });
  // An English browser throughout: only the account's region may decide.
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 375, height: 812 } });
  try {
    // Synthetic accounts: buyer 1 stays in the Arabic region, buyer 2 is placed in the international region.
    await app.restart({}, () => {
      const state = app.state();
      state.users.find((user: { id: string }) => user.id === 'local_buyer_2').region = 'en';
      writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });
    const login = async (email: string) => {
      const response = await context.request.post(app.origin + '/api/auth/login', { data: { email, password: LOCAL_SEED_PASSWORD } });
      expect(response.ok()).toBe(true);
      return (await response.json()).token as string;
    };
    const admin = await login('admin@local.le3eb.invalid');
    for (const [region, title] of Object.entries(titles)) {
      const created = await context.request.post(app.origin + '/api/admin/home-banners', {
        headers: { Authorization: 'Bearer ' + admin },
        multipart: {
          metadata: JSON.stringify({ region, title, order: 1, target: { type: 'none' }, startsAt: null, endsAt: null }),
          image: { name: 'banner.jpg', mimeType: 'image/jpeg', buffer: readFileSync('client/public/game-pubg.jpg') },
        },
      });
      expect(created.status()).toBe(201);
      expect((await context.request.post(`${app.origin}/api/admin/home-banners/${(await created.json()).id}/publication`, {
        headers: { Authorization: 'Bearer ' + admin }, data: { published: true } })).ok()).toBe(true);
    }

    const open = async (email: string) => {
      const token = await login(email);
      const page = await context.newPage();
      await page.addInitScript(({ key, value }) => { localStorage.setItem(key, value); localStorage.setItem('le3eb_locale', 'en'); }, { key: BUSINESS_TOKEN_KEY, value: token });
      await page.goto(app.origin);
      return page;
    };
    const shows = async (page: Page, own: string, other: string) => {
      const carousel = page.getByRole('region', { name: 'Home banners' });
      const picture = carousel.getByRole('img', { name: own }).first();
      await expect(picture).toBeVisible();
      // The picture itself is drawn, not only its frame.
      await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      await expect(page.getByRole('img', { name: other })).toHaveCount(0);
    };

    const first = await open('buyer1@local.le3eb.invalid');
    await shows(first, titles.ar, titles.en);
    await first.close();
    // Another account in the same browser: nothing of the previous account's banners is left.
    const second = await open('buyer2@local.le3eb.invalid');
    await shows(second, titles.en, titles.ar);
    await second.close();
    const again = await open('buyer1@local.le3eb.invalid');
    await shows(again, titles.ar, titles.en);
  } finally { await context.close(); await app.stop(); }
});
