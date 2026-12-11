import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { accountDeletionCopy } from '../../client/components/accountDeletionCopy';
import { createAccountDeletion, COOLING_MS } from '../../backend/domain/accountDeletion';

test('shows real balances in three languages and completes request and verified cancellation', async ({ browser }) => {
  test.setTimeout(120000);
  const app = await isolatedApp({ client: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const screenshots = path.resolve('docs/testing/account-deletion/screenshots');
  mkdirSync(screenshots, { recursive: true });
  try {
    const login = async (email: string) => {
      const response = await page.request.post(app.origin + '/api/auth/login', { data: { email, password: LOCAL_SEED_PASSWORD } });
      expect(response.ok()).toBe(true);
      return response.json();
    };
    const session = await login('buyer1@local.le3eb.invalid');
    const admin = await login('admin@local.le3eb.invalid');
    const adjusted = await page.request.post(app.origin + '/api/admin/operations/users/' + session.user.id + '/wallet-adjust', {
      headers: { Authorization: 'Bearer ' + admin.token }, data: { coinDelta: 1200, diamondDelta: 250, reason: 'Isolated deletion acceptance fixture' },
    });
    expect(adjusted.ok()).toBe(true);
    await page.addInitScript(({ token, key }) => {
      localStorage.setItem(key, token);
      if (!localStorage.getItem('le3eb_locale')) localStorage.setItem('le3eb_locale', 'en');
    }, { token: session.token, key: BUSINESS_TOKEN_KEY });
    await page.goto(app.origin);
    for (const locale of ['en', 'ar', 'tr']) {
      const copy = accountDeletionCopy(locale);
      await page.evaluate(value => localStorage.setItem('le3eb_locale', value), locale);
      await page.goto(app.origin);
      await page.getByRole('button', { name: locale === 'ar' ? 'أنا' : 'Me', exact: true }).click();
      await page.getByRole('button', { name: locale === 'ar' ? 'الإعدادات' : 'Settings', exact: true }).click();
      await expect(page.getByRole('button', { name: copy.title, exact: true })).toBeVisible();
      await page.screenshot({ path: path.join(screenshots, 'settings-' + locale + '.png'), fullPage: true, animations: 'disabled' });
      await page.getByRole('button', { name: copy.title, exact: true }).click();
      await expect(page.getByRole('heading', { name: copy.title, exact: true })).toBeVisible();
      await expect(page.getByText(copy.confirmDiamonds)).toBeVisible();
      await expect(page.locator('dd').last()).toHaveText('250');
      await expect(page.getByRole('button', { name: copy.submit })).toBeDisabled();
      if (locale === 'ar') {
        await page.getByRole('textbox', { name: copy.code }).fill('١٢٣٤٥٦');
        await expect(page.getByRole('textbox', { name: copy.code })).toHaveValue('123456');
        await page.getByRole('textbox', { name: copy.code }).fill('');
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: path.join(screenshots, 'deletion-' + locale + '.png'), fullPage: true, animations: 'disabled' });
    }
    const copy = accountDeletionCopy('tr');
    await page.getByRole('checkbox', { name: copy.confirmCoins }).check();
    await page.getByRole('checkbox', { name: copy.confirmDiamonds }).check();
    await page.getByRole('button', { name: copy.send }).click();
    await expect(page.getByRole('status')).toHaveText(copy.sent);
    let code = '';
    await expect.poll(() => {
      try {
        const row = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').reverse()
          .find(line => line.includes('auth_email_code') && line.includes('delete:' + session.user.id));
        code = row ? JSON.parse(row).code : '';
      } catch { /* wait for disposable provider log */ }
      return code;
    }).toMatch(/^\d{6}$/);
    await page.getByRole('textbox', { name: copy.code }).fill(code);
    await page.getByRole('button', { name: copy.submit }).click();
    await expect(page.getByRole('heading', { name: copy.pending })).toBeVisible();
    await page.screenshot({ path: path.join(screenshots, 'requested-tr.png'), fullPage: true, animations: 'disabled' });
    await page.getByRole('button', { name: copy.exit }).click();
    // Welcome email flow verifies credentials again and offers only cancellation.
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await page.getByRole('textbox', { name: 'Email' }).fill('buyer1@local.le3eb.invalid');
    await page.getByRole('button', { name: 'Send verification code', exact: true }).click();
    await expect.poll(() => {
      const row = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').reverse()
        .find(line => line.includes('auth_email_code') && line.includes('buyer1@local.le3eb.invalid') && JSON.parse(line).purpose === 'login');
      code = row ? JSON.parse(row).code : ''; return code;
    }).toMatch(/^\d{6}$/);
    await page.getByRole('textbox', { name: 'Verification code' }).fill(code);
    await page.getByRole('button', { name: 'Verify', exact: true }).click();
    await expect(page.getByRole('heading', { name: copy.pending })).toBeVisible();
    expect(await page.evaluate(key => localStorage.getItem(key), BUSINESS_TOKEN_KEY)).toBeNull();
    await page.screenshot({ path: path.join(screenshots, 'cancellation-tr.png'), fullPage: true, animations: 'disabled' });
    await page.getByRole('button', { name: copy.cancel }).click();
    await expect(page.getByRole('heading', { name: copy.cancelled })).toBeVisible();
    expect(app.state().users.find((u: { id: string }) => u.id === session.user.id).deletion).toBeUndefined();
    expect(app.state().wallets[session.user.id].balance).toBe(1200);
  } finally { await context.close(); await app.stop(); }
});

test('redacts sender bodies and cached messages while preserving peer messages and three-language deletion hints', async ({ browser }) => {
  test.setTimeout(120000);
  const app = await isolatedApp({ client: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(15000);
  // Vite's development socket can reload the page on restart even with HMR off.
  // Isolate only that development transport; all product HTTP APIs remain real.
  await page.routeWebSocket(/^ws:\/\/127\.0\.0\.1:\d+\//, () => {});
  let documentNavigations = 0;
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) documentNavigations++; });
  try {
    const login = async (email: string) => (await page.request.post(app.origin + '/api/auth/login',
      { data: { email, password: LOCAL_SEED_PASSWORD } })).json();
    const buyer = await login('buyer1@local.le3eb.invalid');
    const peer = await login('pubg@local.le3eb.invalid');
    const companion = app.state().companions.find((c: { userId: string }) => c.userId === peer.user.id);
    const auth = (token: string) => ({ Authorization: 'Bearer ' + token });
    const opened = await page.request.post(app.origin + '/api/conversations', { headers: auth(buyer.token), data: { companionId: companion.id } });
    const conversation = await opened.json();
    const endpoint = app.origin + '/api/conversations/' + conversation.id + '/messages';
    expect((await page.request.post(endpoint, { headers: auth(peer.token), data: { content: 'Message from the remaining participant' } })).ok()).toBe(true);
    expect((await page.request.post(endpoint, { headers: auth(buyer.token), data: { content: 'Private sender text must disappear' } })).ok()).toBe(true);
    await page.addInitScript(({ token, key }) => {
      localStorage.setItem(key, token);
      if (!localStorage.getItem('le3eb_locale')) localStorage.setItem('le3eb_locale', 'en');
    },
      { token: peer.token, key: BUSINESS_TOKEN_KEY });
    await page.goto(app.origin);
    await page.getByRole('button', { name: 'Messages', exact: true }).click();
    await page.getByRole('button').filter({ hasText: buyer.user.username }).click();
    await expect(page.getByText('Private sender text must disappear', { exact: true })).toBeVisible();
    await expect(page.getByText('Message from the remaining participant', { exact: true })).toBeVisible();
    const navigationCount = documentNavigations;
    await app.restart({}, () => {
      const fixture = app.state();
      createAccountDeletion(fixture, () => {}).request(buyer.user.id, true, Date.now() - COOLING_MS - 1000);
      writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(fixture));
    });
    // Polling must redact already-loaded messages, including pages outside the incremental after cursor.
    await expect(page.getByText('Private sender text must disappear', { exact: true })).toHaveCount(0, { timeout: 12000 });
    await expect(page.getByText('Message from the remaining participant', { exact: true })).toBeVisible();
    await expect(page.getByText(accountDeletionCopy('en').deletedMessage, { exact: true })).toBeVisible();
    expect(documentNavigations).toBe(navigationCount);
    const body = await (await page.request.get(endpoint, { headers: auth(peer.token) })).json();
    expect(body.messages.map((m: { content: string }) => m.content)).toEqual(['Message from the remaining participant', '']);
    expect(JSON.stringify(app.state().conversations)).not.toContain('Private sender text must disappear');
    for (const locale of ['en', 'ar', 'tr']) {
      await page.evaluate(value => localStorage.setItem('le3eb_locale', value), locale);
      await page.goto(app.origin);
      await page.getByRole('button', { name: locale === 'ar' ? 'الرسائل' : 'Messages', exact: true }).click();
      await page.getByRole('button', { name: new RegExp(accountDeletionCopy(locale).deletedMessage) }).click();
      await expect(page.getByText(accountDeletionCopy(locale).deletedMessage, { exact: true })).toBeVisible();
      await expect(page.getByText('Message from the remaining participant', { exact: true })).toBeVisible();
      await page.screenshot({ path: path.resolve('docs/testing/account-deletion/screenshots/chat-deleted-' + locale + '.png'), fullPage: true, animations: 'disabled' });
    }
  } finally { try { await page.close(); } finally { await app.stop(); } }
});
