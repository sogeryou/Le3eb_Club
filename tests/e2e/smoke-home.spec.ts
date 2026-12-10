import { expect, test } from '../helpers/legacyE2e';

test.describe('e2e', () => {

  test('home loads', async ({ page }) => {
  await page.goto('/');
    await expect(page.locator('body')).toBeVisible();
  });
});
