import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { test, expect } from '@playwright/test';
import { isolatedApp } from '../helpers/isolatedApp';
let app: Awaited<ReturnType<typeof isolatedApp>>;
test.beforeAll(async () => { app = await isolatedApp({ client: true, seeded: false }); });
test.afterAll(async () => { await app?.stop(); });

const expected = {
  en: { privacy: 'Privacy Policy', terms: 'Terms of Service', effective: 'Takes effect on the official launch date', dir: 'ltr' },
  ar: { privacy: 'سياسة الخصوصية', terms: 'شروط الخدمة', effective: 'تسري اعتباراً من تاريخ الإطلاق الرسمي', dir: 'rtl' },
  tr: { privacy: 'Gizlilik Politikası', terms: 'Hizmet Şartları', effective: 'Resmi yayına alındığı tarihte yürürlüğe girer', dir: 'ltr' },
} as const;

for (const kind of ['privacy', 'terms'] as const) {
  test(`/${kind} is public, refreshable and shows the operator, contact and launch-day wording in three languages`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(app.origin + '/' + kind);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 16, 26)');
    for (const [lang, copy] of Object.entries(expected)) {
      await page.getByRole('combobox').selectOption(lang);
      await page.reload();
      await expect(page.getByRole('combobox')).toHaveValue(lang);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy[kind]);
      await expect(page.locator('main')).toHaveAttribute('lang', lang);
      await expect(page.locator('html')).toHaveAttribute('dir', copy.dir);
      await expect(page.locator('main')).toHaveAttribute('dir', copy.dir);
      await expect(page.locator('main section')).toHaveCount(kind === 'privacy' ? 11 : 12);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      await expect(page.locator('.legal-notice')).toBeVisible();
      await expect(page.locator('.legal-meta')).toContainText('Laeeb');
      await expect(page.getByRole('link', { name: 'support@le3eb.club' })).toHaveAttribute('href', 'mailto:support@le3eb.club');
      await expect(page.getByTestId('legal-effective')).toContainText(copy.effective);
      const text = await page.locator('main').innerText();
      expect(text).not.toMatch(/待填|Redis|Sentry|\bS3\b|JSON/);
      expect(text).not.toMatch(/[一-鿿]/);
      await expect(page.getByRole('combobox').locator('option')).toHaveCount(3);
      const clauses = { en: ['30 days', '1 year', '5 years', 'not available in this version', 'one month', 'US$100', 'courts of Singapore'], ar: ['30 يوماً', 'سنة واحدة', '5 سنوات', 'غير متاح في هذا الإصدار', 'الشهر الواحد', '100 دولار أمريكي', 'محاكم سنغافورة'], tr: ['30 gün', '1 yıl', '5 yıl', 'bu sürümde kullanılamaz', 'bir ay', '100 ABD doları', 'Singapur mahkemeleri'] }[lang as keyof typeof expected];
      for (const clause of kind === 'privacy' ? clauses.slice(0, 4) : clauses.slice(4)) expect(text).toContain(clause);
      const deletionPhrases = {
        en: ['posts, comments and reviews you published', 'deletion notice'],
        ar: ['نصوص المنشورات والتعليقات والتقييمات التي نشرتها', 'إشعاراً بالحذف'],
        tr: ['yayımladığınız gönderilerin, yorumların ve değerlendirmelerin metinleri', 'silinme bildirimi'],
      }[lang as keyof typeof expected];
      for (const phrase of deletionPhrases) expect(text).toContain(phrase);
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

test('the settings page opens the legal texts inside the app, with a title bar and a back arrow', async ({ page }) => {
  const seeded = await isolatedApp({ client: true });
  try {
    const response = await page.request.post(seeded.origin + '/api/auth/login', { data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
    expect(response.ok()).toBe(true);
    const { token } = await response.json();
    await page.addInitScript(({ key, token }) => {
      localStorage.setItem(key, token); localStorage.setItem('le3eb_locale', 'en');
    }, { key: BUSINESS_TOKEN_KEY, token });
    await page.goto(seeded.origin);
    await page.getByRole('button', { name: 'Me', exact: true }).last().click();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    for (const [name, sections] of [['Privacy Policy', 11], ['Terms of Service', 12]] as const) {
      await page.getByRole('button', { name, exact: true }).click();
      // The legal text opens as an in-app page: the address stays on the app and the page keeps the standard header.
      await expect(page).toHaveURL(seeded.origin + '/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
      await expect(page.locator('.legal-body section')).toHaveCount(sections);
      await expect(page.locator('.legal-meta')).toContainText('support@le3eb.club');
      await expect(page.getByTestId('legal-effective')).toBeVisible();
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    }
  } finally { await seeded.stop(); }
});
