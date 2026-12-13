import { test, expect } from '@playwright/test';
import { ledgerFixture } from '../helpers/ledgerFixture';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { giftCopy } from '../../client/components/giftCopy';

test('profile and chat send gifts in three languages at 390px', async ({ browser, request }, info) => {
  test.setTimeout(180000);
  const app = await ledgerFixture(true);
  try {
    const { token } = await (await request.post(app.origin + '/api/auth/login', {
      data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    })).json();
    const player = (await (await request.post(app.origin + '/api/auth/login', {
      data: { email: 'pubg@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    })).json()).token;
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const copy = giftCopy[locale];
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      page.setDefaultTimeout(15000);
      await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
      await page.addInitScript(({ token, locale }) => {
        if (localStorage.getItem('business_workbench_token')) return;
        localStorage.setItem('le3eb_locale', locale);
        localStorage.setItem('business_workbench_token', token);
        sessionStorage.setItem('business_ui_authenticated', '1');
      }, { token, locale });
      const capture = async (stage: string) => {
        const name = locale + '-' + stage + '.png';
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.screenshot({ path: process.env.GIFT_CAPTURE ? 'docs/testing/gifts/' + name : info.outputPath(name), animations: 'disabled' });
      };
      await page.goto(app.origin);
      await page.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true }).first().click();
      const button = page.getByRole('button', { name: copy.title, exact: true });
      await expect(button).toBeVisible();
      const dialog = page.getByRole('dialog', { name: copy.title });
      const rose = { en: 'Rose', ar: 'وردة', tr: 'Gül' }[locale];
      for (const stage of ['profile', 'chat']) {
        if (stage === 'chat') await page.getByRole('button', { name: { en: 'Chat', ar: 'محادثة', tr: 'Sohbet' }[locale], exact: true }).click();
        await button.click();
        await expect(dialog).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
        await dialog.getByRole('button', { name: new RegExp(rose) }).click();
        if (stage === 'profile') await dialog.getByRole('button', { name: '+', exact: true }).click();
        await capture(stage);
        const result = page.waitForResponse(response => response.url().endsWith('/api/gifts/send'));
        await dialog.getByRole('button', { name: new RegExp('^' + copy.send) }).click();
        expect((await result).status()).toBe(201);
        await expect(dialog).toHaveCount(0);
      }
      await expect(page.getByText('🌹 ' + rose + ' × 1', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('🌹 ' + rose + ' × 2', { exact: true }).first()).toBeVisible();
      await expect(page.getByText(copy.sent, { exact: true })).toHaveCount(0);
      await capture('messages');
      for (const income of [false, true]) {
        if (income) await page.addInitScript(value => localStorage.setItem('business_workbench_token', value), player);
        await page.goto(app.origin);
        await page.getByRole('button', { name: { en: 'Me', ar: 'أنا', tr: 'Profilim' }[locale], exact: true }).click();
        await page.getByRole('button', { name: { en: 'Wallet', ar: 'المحفظة', tr: 'Cüzdan' }[locale], exact: true }).click();
        await page.locator('button:has(svg.lucide-history)').first().click();
        if (income) await page.getByRole('button', { name: { en: 'Diamonds', ar: 'الألماس', tr: 'Elmas' }[locale], exact: true }).click();
        await expect(page.getByText(income ? copy.income : copy.sent, { exact: true }).first()).toBeVisible();
        await capture(income ? 'income' : 'payment');
      }
      await page.close();
    }
    expect(app.state().wallets.local_buyer_1.balance).toBe(41);
  } finally { await app.stop(); }
});
