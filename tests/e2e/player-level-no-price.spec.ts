import path from 'node:path';
import { expect as baseExpect, test } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

const expect = baseExpect.configure({ timeout: 15_000 });
const copy = {
  en: { me: 'Me', playerCenter: 'Player Center', playerLevel: 'Player Level', myLevel: 'My Level', benefits: 'Level Benefits',
    columns: ['Level', 'Points', 'Exposure'], current: 'Current Benefits', exposure: 'Exposure', price: /Pric/i },
  ar: { me: 'أنا', playerCenter: 'مركز اللاعب', playerLevel: 'مستوى اللاعب', myLevel: 'مستواي', benefits: 'مزايا المستوى',
    columns: ['المستوى', 'النقاط', 'الظهور'], current: 'المزايا الحالية', exposure: 'الظهور', price: /السعر/ },
  tr: { me: 'Profilim', playerCenter: 'Oyuncu Merkezi', playerLevel: 'Oyuncu Seviyesi', myLevel: 'Seviyem', benefits: 'Seviye Avantajları',
    columns: ['Seviye', 'Puan', 'Görünürlük'], current: 'Mevcut Avantajlar', exposure: 'Görünürlük', price: /Fiyat/i },
} as const;

test('the level pages show no price, in English, Arabic and Turkish', async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  const evidence = process.env.QA_CAPTURE ? path.resolve('qa-artifacts/level-no-price') : info.outputPath('evidence');
  try {
    const login = await page.request.post(app.origin + '/api/auth/login', { data: { email: 'pubg@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
    expect(login.ok()).toBeTruthy();
    const token = (await login.json()).token as string;
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const text = copy[locale];
      const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
      try {
        await context.addInitScript(({ token, storageKey, locale }) => {
          localStorage.setItem(storageKey, token);
          localStorage.setItem('le3eb_locale', locale);
        }, { token, storageKey: BUSINESS_TOKEN_KEY, locale });
        const tab = await context.newPage();
        tab.setDefaultTimeout(15_000);
        const shot = async (name: string) => {
          // A phone-width page never scrolls sideways, in either direction.
          expect(await tab.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
          await tab.screenshot({ path: path.join(evidence, `${name}-${locale}.png`), animations: 'disabled', fullPage: true });
        };
        await tab.goto(app.origin);
        await tab.getByRole('button', { name: text.me, exact: true }).click();
        await tab.getByRole('button', { name: text.playerCenter }).click();
        await tab.getByRole('button', { name: text.playerLevel }).click();

        // My Level: the current benefits list exposure only.
        await expect(tab.getByRole('heading', { name: text.myLevel, exact: true })).toBeVisible();
        await expect(tab.getByText(text.current)).toBeVisible();
        await expect(tab.getByText(text.exposure, { exact: true })).toBeVisible();
        await expect(tab.getByText(text.price)).toHaveCount(0);
        expect(await tab.evaluate(() => document.documentElement.dir)).toBe(locale === 'ar' ? 'rtl' : 'ltr');
        await shot('my-level');

        // Level Benefits: the comparison table has three columns and no price anywhere.
        await tab.getByRole('button', { name: text.benefits, exact: true }).click();
        await expect(tab.getByRole('heading', { name: text.benefits, exact: true })).toBeVisible();
        await expect(tab.getByRole('columnheader')).toHaveText([...text.columns]);
        await expect(tab.getByRole('row')).toHaveCount(7);
        await expect(tab.getByText(text.price)).toHaveCount(0);
        await expect(tab.getByText('$')).toHaveCount(0);
        // The empty earnings estimator is gone.
        await expect(tab.getByText(/Earnings Estimator|حاسبة الأرباح|Kazanç Hesaplayıcı/)).toHaveCount(0);
        await shot('level-benefits');
      } finally { await context.close(); }
    }
  } finally { await app.stop(); }
});
