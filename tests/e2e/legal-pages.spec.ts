import { test, expect } from '@playwright/test';
import { isolatedApp } from '../helpers/isolatedApp';
let app: Awaited<ReturnType<typeof isolatedApp>>;
test.beforeAll(async () => { app = await isolatedApp({ client: true, seeded: false }); });
test.afterAll(async () => { await app?.stop(); });
for (const route of ['/privacy', '/terms']) {
  test(`${route} is public, translated, refreshable and RTL in Arabic`, async ({ page }) => {
    await page.goto(app.origin + route);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 16, 26)');
    await page.getByRole('combobox').selectOption('zh-CN');
    await expect(page.getByText('主体：[待填]', { exact: true })).toBeVisible();
    await expect(page.getByText('联系邮箱：[待填]', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('主体：[待填]', { exact: true })).toBeVisible();
    await page.getByRole('combobox').selectOption('en');
    await expect(page.getByText('Operator: [待填]', { exact: true })).toBeVisible();
    await page.getByRole('combobox').selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('main')).toHaveAttribute('lang', 'ar');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.screenshot({ path: `docs/acceptance/${route.slice(1)}-ar.png`, fullPage: true });
    await page.getByRole('combobox').selectOption('en');
    await page.screenshot({ path: `docs/acceptance/${route.slice(1)}-en.png`, fullPage: true });
  });
}
test('welcome and OAuth email entry expose legal links without authentication', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('le3eb_locale', 'en'));
  await page.goto(app.origin);
  await expect(page.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy');
  await expect(page.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute('href', '/terms');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Privacy Policy' })).toBeVisible();
});

for (const route of ['/privacy', '/terms']) {
  test(`${route} Turkish template preserves letters, placeholders and LTR after refresh`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('le3eb_locale', 'tr'));
    await page.goto(app.origin + route);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(route === '/privacy' ? 'Gizlilik Politikası' : 'Hizmet Şartları');
    await expect(page.getByText('İşletmeci: [待填]', { exact: true })).toBeVisible();
    await expect(page.getByText('İletişim e-postası: [待填]', { exact: true })).toBeVisible();
    await expect(page.locator('main')).toHaveAttribute('lang', 'tr');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await page.reload();
    await expect(page.getByRole('combobox')).toHaveValue('tr');
    await page.screenshot({ path: `docs/acceptance/${route.slice(1)}-tr.png`, fullPage: true });
  });
}
