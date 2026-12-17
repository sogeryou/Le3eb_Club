import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';

test('Turkish seven-page walkthrough, locale switching and mocked Google entry', async ({ browser }, info) => {
  test.setTimeout(120_000);
  const app = await isolatedApp({ client: true, env: { GOOGLE_AUTH_CLIENT_ID: 'fixture-client.apps.googleusercontent.com' } });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'tr-TR' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const errors: string[] = [];
  page.on('pageerror', error => {
    // Vite's development transport can close during full navigation; the app uses HTTP polling.
    if (error.message !== 'WebSocket closed without opened.') errors.push(error.message);
  });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => {
    if (route.request().url().startsWith('https://accounts.google.com/gsi/client')) return route.fulfill({
      contentType: 'application/javascript', body: `window.google={accounts:{id:{initialize(){},renderButton(host,options){host.dataset.googleLocale=options.locale;const button=document.createElement('button');button.textContent='Google ile devam et';button.type='button';host.append(button)}}}};`,
    });
    return route.abort();
  });
  const shot = async (name: string) => {
    const folder = process.env.TURKISH_SCREENSHOTS ? 'docs/testing/turkish/screenshots' : info.outputPath('screenshots');
    mkdirSync(folder, { recursive: true });
    await page.screenshot({ path: path.join(folder, name + '.png'), animations: 'disabled', fullPage: true });
  };
  try {
    const response = await page.request.post(app.origin + '/api/auth/login', {
      data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    });
    expect(response.ok()).toBeTruthy();
    const { token } = await response.json();
    await context.addInitScript(token => {
      localStorage.setItem('le3eb_locale', 'tr');
      if (token) localStorage.setItem('business_workbench_token', token);
    }, token);
    await page.goto(app.origin);
    await expect(page.getByRole('heading', { name: 'Popüler Oyunlar' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
    await expect(page.getByText('Free Fire', { exact: true }).last()).toHaveCSS('text-transform', 'none');
    await shot('01-home');
    await page.getByText('PUBG Mobile', { exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'PUBG Mobile', level: 1 })).toBeVisible();
    await shot('02-game');
    await page.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true }).first().click();
    await expect(page.getByRole('button', { name: 'Oyna', exact: true })).toBeVisible();
    await expect(page.getByText('0 Takipçi', { exact: true })).toBeVisible();
    await expect(page.locator('[data-id-label]').first()).toContainText('Kimlik: local_cp');
    await page.getByRole('button', { name: 'Hizmet', exact: true }).click();
    await expect(page.getByText('/ saat', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('0 Sipariş', { exact: true })).toBeVisible();
    // The profile's reviews block is only a heading and a link to the full list, where the count lives.
    await expect(page.getByRole('heading', { name: 'Kullanıcı Değerlendirmeleri', exact: true })).toBeVisible();
    await expect(page.getByText('0 Değerlendirme', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Tümünü Gör', exact: true })).toBeVisible();
    await shot('03-companion');
    await page.getByRole('button', { name: 'Sohbet', exact: true }).click();
    await page.getByRole('button', { name: 'Sohbet seçenekleri', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Engelle', exact: true })).toBeVisible();
    // The chat menu is a bottom sheet: Escape closes it and gives focus back to the menu key.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Engelle', exact: true })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Sohbet seçenekleri', exact: true })).toBeFocused();
    await page.getByRole('button', { name: 'Geri', exact: true }).first().click();
    await page.getByRole('button', { name: 'Oyna', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Siparişi onayla', exact: true })).toBeVisible();
    await shot('04-order');
    // Review only: no order submission, real payment, mail provider or OAuth.
    await page.goto(app.origin);
    await page.getByRole('button', { name: 'Profilim', exact: true }).click();
    await expect(page.getByRole('button', { name: /Cüzdan/ }).first()).toBeVisible();
    await page.getByRole('button', { name: /Cüzdan/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Cüzdan', exact: true })).toBeVisible();
    // Wallet keeps only the balance and no split; the money-policy box is gone.
    await expect(page.getByText(/^Satın alınan \S+ · Hediye \S+$/)).toHaveCount(0);
    await expect(page.getByText('1 USD = 100 jeton (kanal ücretleri düşülmeden önce).', { exact: true })).toHaveCount(0);
    await shot('05-wallet');
    await page.getByRole('button', { name: 'Geri', exact: true }).first().click();
    await page.getByRole('button', { name: 'Ayarlar', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Hizmet Şartları', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Dil', exact: true }).click();
    await expect(page.locator('button[lang]')).toHaveText(['English', 'العربية', 'Türkçe']);
    await shot('09-language-picker');
    await page.getByRole('button', { name: 'العربية', exact: true }).click();
    await page.getByRole('button', { name: 'Onayla', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await page.getByRole('button', { name: 'رجوع', exact: true }).first().click();
    await page.getByRole('button', { name: 'الرئيسية', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'العوالم الشائعة' })).toBeVisible();
    await expect(page.locator('[data-view="HOME"]')).toHaveAttribute('dir', 'rtl');
    await shot('08-home-ar');
    await page.getByRole('button', { name: 'أنا', exact: true }).click();
    await page.getByRole('button', { name: 'الإعدادات', exact: true }).click();
    await page.getByRole('button', { name: 'اللغة', exact: true }).click();
    await page.getByRole('button', { name: 'Türkçe', exact: true }).click();
    await page.getByRole('button', { name: 'تأكيد', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
    await page.goto(app.origin);
    await page.getByRole('button', { name: 'Profilim', exact: true }).click();
    await shot('07-me');
    await context.clearCookies();
    await page.evaluate(() => { localStorage.removeItem('business_workbench_token'); sessionStorage.clear(); });
    // New context avoids the authenticated init script when collecting login.
    const loginContext = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-SA' });
    await loginContext.route('https://accounts.google.com/**', route => route.fulfill({ contentType: 'application/javascript', body: `window.google={accounts:{id:{initialize(){},renderButton(host,options){host.dataset.googleLocale=options.locale;const button=document.createElement('button');button.textContent='Google ile devam et';button.type='button';host.append(button)}}}};` }));
    const login = await loginContext.newPage();
    login.setDefaultTimeout(15_000);
    await login.goto(app.origin);
    await login.getByRole('combobox', { name: 'اللغة', exact: true }).selectOption('tr');
    await expect(login.getByRole('heading', { name: 'Bir sonraki takım arkadaşını bul' })).toBeVisible();
    await login.getByRole('button', { name: 'Giriş yap', exact: true }).click();
    await expect(login.locator('[data-google-locale="tr"]')).toBeVisible();
    const folder = process.env.TURKISH_SCREENSHOTS ? 'docs/testing/turkish/screenshots' : info.outputPath('screenshots');
    await login.screenshot({ path: path.join(folder, '06-login.png'), animations: 'disabled', fullPage: true });
    await login.getByRole('textbox', { name: /^E-posta/ }).fill('turkish-fixture@example.test');
    const sent = login.waitForRequest(request => request.url().endsWith('/api/auth/email-code/send'));
    await login.getByRole('button', { name: 'Doğrulama kodu gönder', exact: true }).click();
    expect((await sent).postDataJSON().locale).toBe('tr');
    await expect.poll(() => {
      const entry = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').find(line => line.includes('auth_email_code') && line.includes('turkish-fixture@example.test'));
      return entry ? JSON.parse(entry) : undefined;
    }, { timeout: 5000 }).toMatchObject({ locale: 'tr', subject: 'Le3eb doğrulama kodunuz' });
    await expect(login.getByRole('heading', { name: 'E-postanızı doğrulayın' })).toBeVisible();
    await loginContext.close();
    expect(errors).toEqual([]);
  } finally { await context.close(); await app.stop(); }
});
