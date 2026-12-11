import { expect, test } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { welcomeCopy } from '../../client/components/auth/welcomeCopy';
import { regionCopy } from '../../client/components/RegionChangePanel';

test('real nationality, asset consent and operations review screens in ar/tr/en', async ({ browser }, info) => {
  test.setTimeout(240000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 45000 });
  const evidence = process.env.REGION_CAPTURE_EVIDENCE ? path.join(process.cwd(), 'docs/testing/regions') : info.outputPath('regions');
  mkdirSync(evidence, { recursive: true });
  const api = await browser.newContext();
  try {
    const login = async (email: string) => {
      const result = await api.request.post(app.origin + '/api/auth/login', { data: { email, password: LOCAL_SEED_PASSWORD } });
      expect(result.ok()).toBe(true); return (await result.json()).token as string;
    };
    const admin = await login('admin@local.le3eb.invalid'); const buyer = await login('buyer1@local.le3eb.invalid');
    for (const body of [{ coinDelta: 70, diamondDelta: 20, coinBucket: 'PURCHASED' }, { coinDelta: 30, diamondDelta: 0, coinBucket: 'GIFTED' }]) {
      const result = await api.request.post(app.origin + '/api/admin/operations/users/local_buyer_1/wallet-adjust', {
        headers: { Authorization: 'Bearer ' + admin }, data: { ...body, reason: 'Disposable screenshot fixture only' },
      }); expect(result.ok()).toBe(true);
    }
    for (const locale of ['ar', 'en', 'tr'] as const) {
      const copy = welcomeCopy[locale]; const c = regionCopy[locale];
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        await context.addInitScript(value => localStorage.setItem('le3eb_locale', value), locale);
        const page = await context.newPage(); await page.goto(app.origin);
        await page.getByRole('button', { name: copy.register, exact: true }).click();
        const email = 'region-browser-' + locale + '@local.le3eb.invalid';
        await page.getByRole('textbox', { name: copy.email }).fill(email);
        await page.getByRole('button', { name: copy.send }).click();
        let code = '';
        await expect.poll(() => {
          try { const entry = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').find(line => line.includes('auth_email_code') && line.includes(email)); code = entry ? JSON.parse(entry).code : ''; } catch { /* local mail pending */ }
          return code;
        }).toMatch(/^\d{6}$/);
        await page.getByRole('textbox', { name: copy.code }).fill(code);
        await page.getByRole('button', { name: copy.verify, exact: true }).click();
        await expect(page.getByRole('heading', { name: copy.profile })).toBeVisible();
        await page.getByRole('textbox', { name: copy.nickname }).fill('Local Syria Test');
        await page.getByLabel(copy.region).selectOption('SY');
        await page.screenshot({ path: path.join(evidence, 'registration-' + locale + '.png'), fullPage: true });

        await page.evaluate(({ key, token }) => localStorage.setItem(key, token), { key: BUSINESS_TOKEN_KEY, token: buyer });
        await page.goto(app.origin);
        await page.getByRole('button', { name: locale === 'ar' ? 'أنا' : 'Me', exact: true }).click();
        await page.getByRole('button', { name: locale === 'ar' ? 'المحفظة' : 'Wallet', exact: true }).click();
        await expect(page.getByText(c.purchased + ': 70', { exact: true })).toBeVisible();
        await expect(page.getByText(c.gifted + ': 30', { exact: true })).toBeVisible();
        await page.screenshot({ path: path.join(evidence, 'wallet-' + locale + '.png'), fullPage: true });
        await page.goto(app.origin);
        await page.getByRole('button', { name: locale === 'ar' ? 'أنا' : 'Me', exact: true }).click();
        await page.getByRole('button', { name: locale === 'ar' ? 'الإعدادات' : 'Settings', exact: true }).click();
        const panel = page.getByRole('region', { name: c.title });
        await expect(panel.getByText(c.purchased, { exact: true })).toBeVisible();
        await panel.getByLabel(c.target).selectOption('tr');
        await panel.getByLabel(c.reason, { exact: true }).fill('Local test: join Turkish community');
        await panel.getByLabel(c.consent).check(); await panel.getByLabel(c.waive).check();
        await panel.screenshot({ path: path.join(evidence, 'request-' + locale + '.png') });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        if (locale === 'tr') {
          await panel.getByRole('button', { name: c.submit }).click();
          await expect(panel.getByRole('status')).toContainText(c.pending);
        }
      } finally { await context.close(); }
    }
    for (const locale of ['ar', 'en', 'tr'] as const) {
      const c = regionCopy[locale]; const context = await browser.newContext({ viewport: { width: 1280, height: 1500 } });
      try {
        await context.addInitScript(({ key, token, language }) => { localStorage.setItem(key, token); sessionStorage.setItem('business_ui_authenticated', '1'); localStorage.setItem('le3eb_locale', language); }, { key: BUSINESS_TOKEN_KEY, token: admin, language: locale });
        const page = await context.newPage(); await page.goto(app.origin + '/admin');
        const panel = page.locator('details').filter({ has: page.getByText(c.admin, { exact: true }) });
        await expect(panel.getByText('Local test: join Turkish community', { exact: false })).toBeVisible();
        await panel.getByLabel(c.reviewNote).fill('Local evidence review: assets verified');
        await panel.screenshot({ path: path.join(evidence, 'approval-' + locale + '.png') });
        if (locale === 'tr') {
          await panel.getByRole('button', { name: c.approve, exact: true }).click();
          await expect(panel.getByText(c.approved, { exact: false })).toBeVisible();
        }
      } finally { await context.close(); }
    }
    const balance = await api.request.get(app.origin + '/api/regions/me', { headers: { Authorization: 'Bearer ' + buyer } });
    expect((await balance.json()).assets).toMatchObject({ purchasedCoins: 70, giftedCoins: 0, diamonds: 0 });
  } finally { await api.close(); await app.stop(); }
});
