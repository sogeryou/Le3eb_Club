import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import type { PersistedState } from '../../backend/domain/types';
import { ledgerFixture } from '../helpers/ledgerFixture';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { giftCopy } from '../../client/components/giftCopy';

for (const locale of ['en', 'ar', 'tr'] as const) {
  test(`profile, chat and all three gift funding combinations in ${locale} at 390px`, async ({ browser, request }, info) => {
    test.setTimeout(180000);
    const app = await ledgerFixture(true);
    try {
      const { token } = await (await request.post(app.origin + '/api/auth/login', {
        data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
      })).json();
      const player = (await (await request.post(app.origin + '/api/auth/login', {
        data: { email: 'pubg@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
      })).json()).token;
      // Leave one gifted coin so the profile sends a mixed gift and chat uses purchased coins.
      const setup = await request.post(app.origin + '/api/gifts/send', {
        headers: { Authorization: 'Bearer ' + token },
        data: { companionId: 'local_cp_pubg', giftId: 'rose', quantity: 29, unitPrice: 1, requestId: randomUUID() },
      });
      expect(setup.status()).toBe(201);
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
        const back = dialog.getByRole('button', { name: copy.back, exact: true });
        await expect(back).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(back).toHaveCSS('width', '44px');
        await expect(back).toHaveCSS('height', '44px');
        await expect(back.locator('svg')).toHaveCSS('rotate', locale === 'ar' ? '180deg' : 'none');
        await expect(dialog.getByText({
          en: 'Gifted coins are spent first.', ar: 'تُستهلك عملات الهدايا أولًا.', tr: 'Önce hediye jetonlar harcanır.',
        }[locale])).toHaveCount(0);
        await back.click();
        await expect(dialog).toHaveCount(0);
        await button.click();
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
        const sources = page.getByTestId('gift-sources');
        const expected = {
          en: ['Purchased coins 1', 'Gifted 1 · Purchased 1', 'Gifted coins 29'],
          ar: ['العملات المشتراة 1', 'هدية 1 · مشتراة 1', 'عملات الهدايا 29'],
          tr: ['Satın alınan jeton 1', 'Hediye 1 · Satın alınan 1', 'Hediye jeton 29'],
        }[locale];
        await expect(sources).toHaveText(income ? [] : expected);
        for (const row of await sources.all()) {
          expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth &&
            el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight))).toBe(true);
        }
        await capture(income ? 'income' : 'payment');
      }
      await page.close();
      const state: PersistedState = app.state();
      expect(state.wallets.local_buyer_1.balance).toBe(18);
      expect(state.walletTransactions.filter(tx => tx.type === 'GIFT_PAY').map(tx => tx.gift?.payment)).toMatchObject([
        { gifted: 0, purchased: 1 }, { gifted: 1, purchased: 1 }, { gifted: 29, purchased: 0 },
      ]);
    } finally { await app.stop(); }
  });
}

test('Arabic shortfall puts the minus left of both digits and opens recharge at 390px', async ({ page, request }, info) => {
  test.setTimeout(120000);
  const app = await ledgerFixture(true);
  try {
    const { token } = await (await request.post(app.origin + '/api/auth/login', {
      data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    })).json();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
    await page.addInitScript(token => {
      localStorage.setItem('le3eb_locale', 'ar');
      localStorage.setItem('business_workbench_token', token);
      sessionStorage.setItem('business_ui_authenticated', '1');
    }, token);
    await page.goto(app.origin);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true }).first().click();
    await page.getByRole('button', { name: giftCopy.ar.title, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: giftCopy.ar.title });
    await dialog.getByRole('button', { name: /نجمة/ }).click();
    for (let i = 1; i < 7; i++) await dialog.getByRole('button', { name: '+', exact: true }).click();
    await dialog.getByRole('button', { name: /^إرسال/ }).click();
    const alert = dialog.getByRole('alert');
    const amount = alert.locator('bdi');
    await expect(alert).toHaveCSS('direction', 'rtl');
    await expect(amount).toHaveText('−90');
    // React may split the sign and value into separate text nodes. Measure each rendered glyph.
    const [minus, nine, zero] = await amount.evaluate(el => {
      const range = document.createRange();
      return Array.from(el.childNodes).flatMap(node => Array.from(node.textContent ?? '', (_, i) => {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        return range.getBoundingClientRect().left;
      }));
    });
    expect(minus).toBeLessThan(nine);
    expect(nine).toBeLessThan(zero);
    await expect(amount).toHaveAttribute('dir', 'ltr');
    await page.screenshot({ path: process.env.GIFT_CAPTURE ? 'docs/testing/gifts/ar-shortfall.png' : info.outputPath('ar-shortfall.png'),
      animations: 'disabled' });
    await alert.getByRole('button', { name: giftCopy.ar.recharge }).click();
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: 'شحن العملات', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'شحن العملات' })).toBeVisible();
    await expect(page.locator('[data-recharge-package]').first()).toBeEnabled();
    expect(app.state().wallets.local_buyer_1.balance).toBe(50);
  } finally { await app.stop(); }
});
