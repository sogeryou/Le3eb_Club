import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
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

    // Available Companions rows show the rating and the game, not a review count.
    const row = page.getByRole('heading', { name: COMPANION, exact: true }).locator('..');
    await expect(row.locator('p')).toHaveText(/^\d\.\d·PUBG Mobile$/);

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
    const confirm = page.getByRole('alertdialog');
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
    await own.getByRole('button', { name: 'My profile' }).click();
    await expect(own.getByRole('heading', { level: 1, name: COMPANION })).toBeVisible();
    await expect(own.getByRole('button', { name: /^(Follow|Following)$/ })).toHaveCount(0);
    await own.getByRole('button', { name: '1 Followers', exact: true }).click();
    await expect(own.getByRole('heading', { level: 1, name: 'Contacts' })).toBeVisible();
    await expect(own.getByRole('button', { name: 'Followers', exact: true })).toHaveClass(/text-purple-400/);
    await own.getByRole('button', { name: 'Back', exact: true }).first().click();
    await own.getByRole('button', { name: '0 Following', exact: true }).click();
    await expect(own.getByRole('button', { name: 'Following', exact: true })).toHaveClass(/text-purple-400/);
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
