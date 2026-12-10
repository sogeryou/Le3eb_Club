import { test, expect } from '@playwright/test';
import { isolatedApp } from '../helpers/isolatedApp';
let app: Awaited<ReturnType<typeof isolatedApp>>;
test.beforeAll(async () => { app = await isolatedApp({ client: true, seeded: false }); });
test.afterAll(async () => { await app?.stop(); });

const expected = {
  en: { privacy: 'Privacy Policy', terms: 'Terms of Service', effective: 'Takes effect on the official launch date', dir: 'ltr' },
  'zh-CN': { privacy: '隐私政策', terms: '服务条款', effective: '正式上线之日起生效', dir: 'ltr' },
  ar: { privacy: 'سياسة الخصوصية', terms: 'شروط الخدمة', effective: 'تسري اعتباراً من تاريخ الإطلاق الرسمي', dir: 'rtl' },
  tr: { privacy: 'Gizlilik Politikası', terms: 'Hizmet Şartları', effective: 'Resmi yayına alındığı tarihte yürürlüğe girer', dir: 'ltr' },
} as const;

for (const kind of ['privacy', 'terms'] as const) {
  test(`/${kind} is public, refreshable and shows the operator, contact and launch-day wording in four languages`, async ({ page }) => {
    await page.goto(app.origin + '/' + kind);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 16, 26)');
    for (const [lang, copy] of Object.entries(expected)) {
      await page.getByRole('combobox').selectOption(lang);
      if (lang === 'tr') await page.reload();
      await expect(page.getByRole('combobox')).toHaveValue(lang);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy[kind]);
      await expect(page.locator('main')).toHaveAttribute('lang', lang);
      await expect(page.locator('html')).toHaveAttribute('dir', copy.dir);
      await expect(page.locator('.legal-notice')).toBeVisible();
      await expect(page.locator('.legal-meta')).toContainText('Laeeb');
      await expect(page.getByRole('link', { name: 'support@le3eb.club' })).toHaveAttribute('href', 'mailto:support@le3eb.club');
      await expect(page.getByTestId('legal-effective')).toContainText(copy.effective);
      const text = await page.locator('main').innerText();
      expect(text).not.toMatch(/待填|Redis|Sentry|\bS3\b|JSON/);
      if (lang !== 'zh-CN') expect(text.replace('简体中文', '')).not.toMatch(/[一-鿿]/);
      await page.screenshot({ path: `docs/acceptance/${kind}-${lang === 'zh-CN' ? 'zh' : lang}.png`, fullPage: true });
    }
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
