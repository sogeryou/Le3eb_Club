import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

const COMPANION = '[LOCAL] PUBG Player';

test('home carousel, delayed search focus, follow confirmation and own follower links', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const app = await isolatedApp({ client: true });
  const ownerContext = await browser.newContext({ viewport: { width: 375, height: 812 } });
  try {
    const login = async (email: string) => {
      const response = await page.request.post(app.origin + '/api/auth/login', { data: { email, password: LOCAL_SEED_PASSWORD } });
      expect(response.ok()).toBe(true);
      return (await response.json()).token as string;
    };
    const signIn = ({ key, token }: { key: string; token: string }) => {
      localStorage.setItem(key, token);
      localStorage.setItem('le3eb_locale', 'en');
    };
    const buyer = await login('buyer1@local.le3eb.invalid');
    const owner = await login('pubg@local.le3eb.invalid');
    const admin = await login('admin@local.le3eb.invalid');

    // Two published banners. Home reads them without a session, so the region follows the browser language.
    for (const [index, game] of ['pubg', 'fc'].entries()) {
      const created = await page.request.post(app.origin + '/api/admin/home-banners', {
        headers: { Authorization: 'Bearer ' + admin },
        multipart: {
          metadata: JSON.stringify({ region: 'en', title: `Banner ${index + 1}`, order: index + 1, target: { type: 'game', id: game }, startsAt: null, endsAt: null }),
          image: { name: 'banner.jpg', mimeType: 'image/jpeg', buffer: readFileSync(`client/public/game-${game}.jpg`) },
        },
      });
      expect(created.status()).toBe(201);
      const published = await page.request.post(`${app.origin}/api/admin/home-banners/${(await created.json()).id}/publication`, {
        headers: { Authorization: 'Bearer ' + admin }, data: { published: true },
      });
      expect(published.ok()).toBe(true);
    }

    await page.addInitScript(signIn, { key: BUSINESS_TOKEN_KEY, token: buyer });
    await page.goto(app.origin);

    // Banner carousel: one dot per banner, no arrows, moves on its own about every 4 seconds and loops.
    const carousel = page.getByRole('region', { name: 'Home banners' });
    // The slide and its dot share the banner title; the dot is the one labelled with it.
    const dot = (title: string) => carousel.locator(`button[aria-label="${title}"]`);
    await expect(carousel.locator('[data-banner-track]')).toBeVisible();
    await expect(dot('Banner 1')).toHaveAttribute('aria-current', 'true');
    await expect(carousel.getByRole('button', { name: /previous|next/i })).toHaveCount(0);
    await expect(dot('Banner 2')).toHaveAttribute('aria-current', 'true', { timeout: 8_000 });
    await expect(dot('Banner 1')).toHaveAttribute('aria-current', 'true', { timeout: 8_000 });
    await dot('Banner 2').click();
    await expect(dot('Banner 2')).toHaveAttribute('aria-current', 'true');
    // A dot tapped just after the carousel wraps round keeps its banner. The wrap ends on a copy of the
    // first banner and, 160 ms later, swaps in the real one; that swap used to cancel a scroll the tap had
    // just started and leave the first banner showing. The mouse rests on the dot, so auto-advance is paused.
    for (const delay of [0, 60, 90, 120, 150, 200]) {
      await carousel.evaluate(async (region, wait) => {
        const track = region.querySelector<HTMLElement>('[data-banner-track]')!;
        const step = (track.firstElementChild as HTMLElement).offsetWidth + 10;
        const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
        track.scrollTo({ left: step, behavior: 'instant' });
        await sleep(300);
        const wrapped = new Promise(resolve => track.addEventListener('scrollend', resolve, { once: true }));
        track.scrollTo({ left: 2 * step, behavior: 'smooth' }); // what the 4-second tick does on the last banner
        await wrapped;
        await sleep(wait);
        region.querySelector<HTMLElement>('button[aria-label="Banner 2"]')!.click();
      }, delay);
      await expect(dot('Banner 2'), `tapped ${delay} ms after the wrap`).toHaveAttribute('aria-current', 'true');
    }

    // Available Companions rows show the game and no review count. A companion nobody has
    // reviewed yet shows no rating either, rather than "0.0".
    const row = page.getByRole('heading', { name: COMPANION, exact: true }).locator('..');
    await expect(row.locator('p')).toHaveText('PUBG Mobile');

    // Search: the input takes focus once the page has slid in.
    await page.getByRole('button', { name: 'Search', exact: true }).first().click();
    await expect(page.getByRole('textbox')).toBeFocused();
    await page.getByRole('textbox').fill('PUBG');
    await expect(page.getByRole('textbox')).toHaveValue('PUBG');
    await page.getByRole('button', { name: 'Back', exact: true }).first().click();
    await expect(page.getByRole('textbox')).toHaveCount(0);

    // Following never reads "Mutual", and unfollowing asks first.
    await page.getByRole('heading', { name: COMPANION, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: COMPANION })).toBeVisible();
    await expect(page.getByText('Online', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Follow', exact: true }).click();
    const following = page.getByRole('button', { name: 'Following', exact: true });
    await expect(following).toBeVisible();
    await expect(page.getByText('Mutual', { exact: true })).toHaveCount(0);
    await following.click();
    const confirm = page.getByRole('dialog');
    await expect(confirm).toContainText(`Unfollow ${COMPANION}?`);
    await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(confirm).toHaveCount(0);
    await expect(following).toBeVisible();

    // The reviews block on the profile only links to the full list.
    await page.getByRole('button', { name: 'Service', exact: true }).click();
    await expect(page.locator('[data-service-cards]')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'User Reviews', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'View All', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'All Reviews' })).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).first().click();

    // The companion's own Followers / Following open Contacts on the matching tab.
    const own = await ownerContext.newPage();
    await own.addInitScript(signIn, { key: BUSINESS_TOKEN_KEY, token: owner });
    await own.goto(app.origin);
    await own.getByRole('button', { name: 'Me', exact: true }).click();
    // "My profile" loads the profile before showing it. A page opened while that load is pending stays:
    // the Me page has its own Followers link, and the late profile used to replace the Contacts it opened.
    let slowProfile = true;
    await own.route('**/api/community/people/**', async route => {
      if (slowProfile) await new Promise(resolve => setTimeout(resolve, 600));
      await route.continue();
    });
    const lateProfile = own.waitForResponse(response => response.url().includes('/api/community/people/'));
    await own.getByRole('button', { name: 'My profile' }).click();
    await own.getByRole('button', { name: '1 Followers', exact: true }).click();
    await expect(own.getByRole('heading', { level: 1, name: 'Contacts' })).toBeVisible();
    await (await lateProfile).finished();
    await own.waitForTimeout(500);
    await expect(own.getByRole('heading', { level: 1, name: 'Contacts' })).toBeVisible();
    await own.getByRole('button', { name: 'Back', exact: true }).first().click();
    slowProfile = false;

    // The Me page shows the same name and counts, so wait for something only the profile has.
    await own.getByRole('button', { name: 'My profile' }).click();
    await expect(own.getByRole('button', { name: 'Edit Profile', exact: true })).toBeVisible();
    await expect(own.getByRole('heading', { level: 1, name: COMPANION })).toBeVisible();
    await expect(own.getByRole('button', { name: /^(Follow|Following)$/ })).toHaveCount(0);
    await own.getByRole('button', { name: '1 Followers', exact: true }).click();
    await expect(own.getByRole('heading', { level: 1, name: 'Contacts' })).toBeVisible();
    await expect(own.getByRole('button', { name: 'Followers', exact: true })).toHaveAttribute("aria-pressed", "true");
    await own.getByRole('button', { name: 'Back', exact: true }).first().click();
    await own.getByRole('button', { name: '0 Following', exact: true }).click();
    await expect(own.getByRole('button', { name: 'Following', exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(own.getByText('No following yet', { exact: true })).toBeVisible();

    // Confirming the dialog unfollows.
    await following.click();
    await confirm.getByRole('button', { name: 'Unfollow', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Follow', exact: true })).toBeVisible();
    await expect(following).toHaveCount(0);
  } finally {
    await ownerContext.close();
    await app.stop();
  }
});

test('the service card on screen is the service Play orders, after a tab switch and after leaving the order page', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const app = await isolatedApp({ client: true });
  const SERVICES = [
    { id: 'local_cp_pubg', name: 'PUBG Mobile', unitPrice: 7, unit: 'hour' },
    { id: 'local_cp_pubg_ff', name: 'Free Fire', unitPrice: 8, unit: 'hour' },
    { id: 'local_cp_pubg_fc', name: 'EA Sports FC / FC Mobile', unitPrice: 9, unit: 'hour' },
  ];
  try {
    // One companion with three services, and one review for another companion.
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      state.companions.find((companion: { id: string }) => companion.id === 'local_cp_pubg').services = SERVICES;
      state.reviews.push({ id: 'e2e-review', orderId: 'e2e-order', userId: 'local_buyer_2', companionId: 'local_cp_fc',
        rating: 4, content: 'Calm and fun.', status: 'APPROVED', createdAt: Date.now(), updatedAt: Date.now() });
      writeFileSync(file, JSON.stringify(state, null, 2));
    });
    const response = await page.request.post(app.origin + '/api/auth/login', { data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
    expect(response.ok()).toBe(true);
    const token = (await response.json()).token as string;

    // The card resting at the row's start edge is the one the buyer is looking at.
    const shownService = (view: Page) => view.locator('[data-service-cards]').evaluate(row => {
      const box = row.getBoundingClientRect();
      const rtl = getComputedStyle(row).direction === 'rtl';
      const offset = (card: Element) => {
        const rect = card.getBoundingClientRect();
        return Math.abs(rtl ? box.right - rect.right : rect.left - box.left);
      };
      return [...row.children].reduce((nearest, card) => offset(card) < offset(nearest) ? card : nearest).querySelector('h3')?.textContent;
    });

    // English and Arabic: the row scrolls the other way in a right-to-left page.
    for (const locale of ['en', 'ar'] as const) {
      const copy = (text: string, arabic: string) => sourceCopy(locale, text, arabic);
      const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
      try {
        await context.addInitScript(({ key, value, language }) => {
          localStorage.setItem(key, value);
          localStorage.setItem('le3eb_locale', language);
        }, { key: BUSINESS_TOKEN_KEY, value: token, language: locale });
        const view = await context.newPage();
        const key = (name: string) => view.getByRole('button', { name, exact: true });
        const back = key(copy('Back', 'رجوع')).first();
        const orderedService = view.getByRole('heading', { level: 2 });
        await view.goto(app.origin);

        // Home rows: a reviewed companion shows "rating · game".
        await expect(view.getByRole('heading', { name: '[LOCAL] FC Player', exact: true }).locator('..').locator('p'))
          .toHaveText('4.0·EA Sports FC / FC Mobile');

        const detail = view.waitForResponse(reply => reply.url().endsWith('/api/companions/local_cp_pubg'));
        await view.getByRole('heading', { name: COMPANION, exact: true }).click();
        await detail;
        const cards = view.locator('[data-service-card]');
        await expect(cards).toHaveCount(3);
        await expect.poll(() => shownService(view)).toBe(SERVICES[0].name);

        // Choose the third service by tapping its way along the row.
        await cards.nth(1).click();
        await expect.poll(() => shownService(view)).toBe(SERVICES[1].name);
        await cards.nth(2).click();
        await expect.poll(() => shownService(view)).toBe(SERVICES[2].name);
        // The Service Types row under the cards names the selected service and its price.
        const serviceType = view.getByRole('button', { name: SERVICES[2].name });
        await expect(serviceType).toBeVisible();

        // Leaving the tab and coming back keeps that card on screen, and Play orders it.
        await key(copy('Post', 'المنشورات')).click();
        await expect(view.locator('[data-service-cards]')).toHaveCount(0);
        await key(copy('Service', 'الخدمات')).click();
        await expect.poll(() => shownService(view)).toBe(SERVICES[2].name);
        await expect(serviceType).toBeVisible();
        await key(copy('Play', 'العب')).click();
        await expect(orderedService).toHaveText(SERVICES[2].name);

        // So does coming back from the order page.
        await back.click();
        await expect.poll(() => shownService(view)).toBe(SERVICES[2].name);
        await expect(serviceType).toBeVisible();
        await key(copy('Play', 'العب')).click();
        await expect(orderedService).toHaveText(SERVICES[2].name);

        // A different choice follows through the same way.
        await back.click();
        await cards.nth(1).click();
        await expect.poll(() => shownService(view)).toBe(SERVICES[1].name);
        await expect(view.getByRole('button', { name: SERVICES[1].name })).toBeVisible();
        await key(copy('Post', 'المنشورات')).click();
        await key(copy('Service', 'الخدمات')).click();
        await expect.poll(() => shownService(view)).toBe(SERVICES[1].name);
        await key(copy('Play', 'العب')).click();
        await expect(orderedService).toHaveText(SERVICES[1].name);
      } finally {
        await context.close();
      }
    }
  } finally {
    await app.stop();
  }
});

test('a failed directory or post read says so and offers Retry instead of an empty result', async ({ page }) => {
  test.setTimeout(120_000);
  const app = await isolatedApp({ client: true });
  try {
    const response = await page.request.post(app.origin + '/api/auth/login', { data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
    expect(response.ok()).toBe(true);
    await page.addInitScript(({ key, token }) => {
      localStorage.setItem(key, token);
      localStorage.setItem('le3eb_locale', 'en');
    }, { key: BUSINESS_TOKEN_KEY, token: (await response.json()).token as string });

    // Directory read fails: the game page reports it, and Retry brings the companions back.
    const directory = '**/api/companions';
    await page.route(directory, route => route.abort());
    await page.goto(app.origin);
    await page.getByText('PUBG Mobile', { exact: true }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'PUBG Mobile' })).toBeVisible();
    const failed = page.getByRole('alert').filter({ hasText: 'Could not load the directory.' });
    await expect(failed).toBeVisible();
    await expect(page.getByText('No companions found with these filters')).toHaveCount(0);
    await expect(page.getByText('No companions for this game yet')).toHaveCount(0);
    await page.unroute(directory);
    await failed.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByRole('heading', { name: COMPANION, exact: true })).toBeVisible();
    await expect(failed).toHaveCount(0);

    // Post read fails on a profile: the Post tab reports it, and Retry shows the real (empty) list.
    const posts = /\/api\/community\/posts\?author=/;
    await page.route(posts, route => route.abort());
    await page.getByRole('heading', { name: COMPANION, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: COMPANION })).toBeVisible();
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    const postsFailed = page.getByRole('alert').filter({ hasText: 'Could not load posts.' });
    await expect(postsFailed).toBeVisible();
    await expect(page.getByText('No posts yet', { exact: true })).toHaveCount(0);
    await page.unroute(posts);
    await postsFailed.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByText('No posts yet', { exact: true })).toBeVisible();
    await expect(postsFailed).toHaveCount(0);
  } finally {
    await app.stop();
  }
});
