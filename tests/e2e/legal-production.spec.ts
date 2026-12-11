import { test, expect } from '@playwright/test';
import { preview, type PreviewServer } from 'vite';
import path from 'node:path';

let server: PreviewServer;
let origin: string;
test.beforeAll(async () => {
  // Use the actual production bundle built by pnpm build, not mocked import.meta flags.
  server = await preview({ configFile: path.resolve('vite.config.ts'), preview: { host: '127.0.0.1', port: 0 } });
  const address = server.httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Production preview did not bind TCP');
  origin = `http://127.0.0.1:${address.port}`;
});
test.afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
});

for (const kind of ['privacy', 'terms']) {
  test(`production /${kind} has no draft banner and captures en/ar/tr at 375px`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const lang of ['en', 'ar', 'tr']) {
      await page.goto(origin + '/' + kind);
      await page.getByRole('combobox').selectOption(lang);
      await page.reload();
      await expect(page.locator('main')).toHaveAttribute('lang', lang);
      await expect(page.locator('main')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      await expect(page.getByRole('combobox').locator('option')).toHaveCount(3);
      await expect(page.locator('.legal-notice')).toHaveCount(0);
      const text = await page.locator('main').innerText();
      expect(text).not.toMatch(/Redis|\bS3\b|Sentry|JSON|must be operational before launch|planned and must|يجب.*قبل الإطلاق|yayına alınmadan önce işler/);
      expect(text).not.toMatch(/[一-鿿]/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
      const deletionPhrases = {
        en: ['posts, comments and reviews you published', 'deletion notice'],
        ar: ['نصوص المنشورات والتعليقات والتقييمات التي نشرتها', 'إشعاراً بالحذف'],
        tr: ['yayımladığınız gönderilerin, yorumların ve değerlendirmelerin metinleri', 'silinme bildirimi'],
      }[lang as 'en' | 'ar' | 'tr'];
      for (const phrase of deletionPhrases) expect(text).toContain(phrase);
      if (kind === 'terms' && lang === 'tr') await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hizmet Şartları');
      await page.screenshot({ path: `docs/acceptance/${kind}-${lang}.png`, fullPage: true });
    }
  });
}
