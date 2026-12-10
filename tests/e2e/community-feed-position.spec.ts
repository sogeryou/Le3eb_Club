import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

test('returning from a post keeps the community feed where the reader left it', async ({ page }) => {
  const app = await isolatedApp({ client: true });
  try {
    const login = await page.request.post(app.origin + '/api/auth/login', {
      data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    });
    const { token } = await login.json();
    for (let index = 1; index <= 14; index += 1) {
      const response = await page.request.post(app.origin + '/api/community/posts', {
        headers: { Authorization: 'Bearer ' + token },
        multipart: { metadata: JSON.stringify({ clientId: randomUUID(), content: `Feed post number ${index}`, gameId: 'pubg' }) },
      });
      expect(response.status(), `post ${index}`).toBe(201);
    }
    await page.addInitScript(({ token, storageKey }) => {
      localStorage.setItem(storageKey, token);
      localStorage.setItem('le3eb_locale', 'en');
    }, { token, storageKey: BUSINESS_TOKEN_KEY });

    await page.goto(app.origin);
    await page.getByRole('button', { name: 'Community', exact: true }).first().click();
    const target = page.locator('article').filter({ hasText: 'Feed post number 3' }).first();
    await target.scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 200);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
    const before = await page.evaluate(() => window.scrollY);

    await target.getByText('Feed post number 3').click();
    await expect(page.getByRole('button', { name: 'Back' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).first().click();

    await expect(page.locator('article').filter({ hasText: 'Feed post number 3' }).first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 50);
  } finally {
    await app.stop();
  }
});
