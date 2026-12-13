import { randomUUID } from 'node:crypto';
import { test, expect, type APIRequestContext } from '@playwright/test';
import type { PersistedState } from '../../backend/domain/types';
import { ledgerFixture } from '../helpers/ledgerFixture';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { giftCopy } from '../../client/components/giftCopy';

async function giftAccounts(request: APIRequestContext, origin: string) {
  const login = async (account: string, username: string) => {
    const { token } = await (await request.post(origin + '/api/auth/login', {
      data: { email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    })).json();
    const update = await request.patch(origin + '/api/profile/me', {
      headers: { Authorization: 'Bearer ' + token }, data: { username },
    });
    expect(update.status()).toBe(200);
    return token as string;
  };
  return { token: await login('buyer1', 'Sami'), player: await login('pubg', 'Noor') };
}

for (const locale of ['en', 'ar', 'tr'] as const) {
  test(`profile, chat and all three gift funding combinations in ${locale} at 390px`, async ({ browser, request }, info) => {
    test.setTimeout(180000);
    const app = await ledgerFixture(true);
    try {
      const { token, player } = await giftAccounts(request, app.origin);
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
      await page.getByRole('heading', { name: 'Noor', exact: true }).first().click();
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

  test(`gift shortfall, recharge and reselection in ${locale} at 390px`, async ({ page, request }, info) => {
    test.setTimeout(120000);
    const app = await ledgerFixture(true);
    try {
      const { token } = await giftAccounts(request, app.origin);
      const copy = giftCopy[locale];
      await page.setViewportSize({ width: 390, height: 844 });
      await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
      await page.addInitScript(({ token, locale }) => {
        localStorage.setItem('le3eb_locale', locale);
        localStorage.setItem('business_workbench_token', token);
        sessionStorage.setItem('business_ui_authenticated', '1');
      }, { token, locale });
      const requests: string[] = [];
      page.on('request', req => {
        if (req.url().endsWith('/api/gifts/send')) requests.push(req.postDataJSON().requestId);
      });
      const dialog = page.getByRole('dialog', { name: copy.title });
      const open = async () => {
        await page.goto(app.origin);
        await page.getByRole('heading', { name: 'Noor', exact: true }).first().click();
        await page.getByRole('button', { name: copy.title, exact: true }).click();
        await dialog.getByRole('button', { name: /🌟/ }).click();
        for (let i = 1; i < 7; i++) await dialog.getByRole('button', { name: '+', exact: true }).click();
      };
      const send = dialog.getByRole('button', { name: new RegExp('^' + copy.send) });
      const topUp = dialog.getByRole('button', { name: copy.recharge, exact: true });
      const alert = dialog.getByRole('alert');
      await open();
      await send.click();
      await expect(alert).toHaveText({
        en: 'You need 90 more coins', ar: 'ينقصك 90 عملة', tr: '90 jeton daha gerekiyor',
      }[locale]);
      await expect(alert.locator('bdi')).toHaveAttribute('dir', 'ltr');
      await expect(alert.locator('bdi')).toHaveText('90');
      await expect(alert.locator('button, a')).toHaveCount(0);
      await expect(dialog).toContainText('140');
      await expect(send).toHaveCount(0);
      await expect(topUp).toBeVisible();
      await expect(dialog).not.toContainText('[LOCAL]');
      expect(requests).toHaveLength(1);
      const name = locale + '-shortfall.png';
      await page.screenshot({ path: process.env.GIFT_CAPTURE ? 'docs/testing/gifts/' + name : info.outputPath(name), animations: 'disabled' });
      await topUp.click();
      await expect(dialog).toHaveCount(0);
      const recharge = { en: 'Recharge Coins', ar: 'شحن العملات', tr: 'Jeton Yükle' }[locale];
      await page.getByRole('button', { name: recharge, exact: true }).click();
      await expect(page.getByRole('heading', { name: recharge })).toBeVisible();
      await expect(page.locator('[data-recharge-package]').first()).toBeEnabled();
      expect(requests).toHaveLength(1);
      const before: PersistedState = app.state();
      expect(before.wallets.local_buyer_1.balance).toBe(50);
      expect(before.walletTransactions.some(tx => tx.type === 'GIFT_PAY')).toBe(false);

      await open();
      await send.click();
      await expect(topUp).toBeVisible();
      await dialog.getByRole('button', { name: '−', exact: true }).click();
      await expect(alert).toHaveCount(0);
      await expect(send).toContainText('120');
      await send.click();
      await expect(topUp).toBeVisible();
      await dialog.getByRole('button', { name: /🌹/ }).click();
      await expect(topUp).toHaveCount(0);
      await expect(alert).toHaveCount(0);
      // Drop the response after the service commits. A retry must use the same request ID.
      await page.route('**/api/gifts/send', async route => {
        await route.fetch();
        await route.abort();
      }, { times: 1 });
      await send.click();
      await dialog.getByRole('button', { name: new RegExp('^' + copy.retry) }).click();
      await expect(dialog).toHaveCount(0);
      expect(requests).toHaveLength(5);
      expect(requests[4]).toBe(requests[3]);
      expect(new Set(requests).size).toBe(4);
      const after: PersistedState = app.state();
      expect(after.wallets.local_buyer_1.balance).toBe(44);
      expect(after.walletTransactions.filter(tx => tx.type === 'GIFT_PAY')).toHaveLength(1);
    } finally { await app.stop(); }
  });
}
