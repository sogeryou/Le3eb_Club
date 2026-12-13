import { createAssetLedgerService } from '../../backend/domain/assetLedger';
import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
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
      await page.getByRole('button', { name: locale === 'ar' ? 'أنا' : locale === 'tr' ? 'Profilim' : 'Me', exact: true }).click();
      await page.getByRole('button', { name: locale === 'ar' ? 'الإعدادات' : locale === 'tr' ? 'Ayarlar' : 'Settings', exact: true }).click();
      if (locale === 'tr') {
        await expect(page.getByRole('heading', { name: 'Ayarlar', exact: true })).toBeVisible();
        await expect(page.getByText('Profili Düzenle', { exact: true })).toBeVisible();
        await expect(page.getByText('Edit Profile', { exact: true })).toHaveCount(0);
      }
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
    // Welcome email flow verifies credentials again in Turkish and offers only cancellation.
    await page.getByRole('button', { name: 'Giriş yap', exact: true }).click();
    await page.getByRole('textbox', { name: 'E-posta' }).fill('buyer1@local.le3eb.invalid');
    await page.getByRole('button', { name: 'Doğrulama kodu gönder', exact: true }).click();
    await expect.poll(() => {
      const row = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').reverse()
        .find(line => line.includes('auth_email_code') && line.includes('buyer1@local.le3eb.invalid') && JSON.parse(line).purpose === 'login');
      code = row ? JSON.parse(row).code : ''; return code;
    }).toMatch(/^\d{6}$/);
    await page.getByRole('textbox', { name: 'Doğrulama kodu' }).fill(code);
    await page.getByRole('button', { name: 'Doğrula', exact: true }).click();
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
      const copy = accountDeletionCopy(locale);
      await page.evaluate(value => localStorage.setItem('le3eb_locale', value), locale);
      await page.goto(app.origin);
      await page.getByRole('button', { name: locale === 'ar' ? 'الرسائل' : locale === 'tr' ? 'Mesajlar' : 'Messages', exact: true }).click();
      await expect(page.getByText(copy.deletedAccount, { exact: true }).first()).toBeVisible();
      await page.getByRole('button', { name: new RegExp(copy.deletedMessage) }).click();
      await expect(page.getByRole('heading', { name: copy.deletedAccount, exact: true })).toBeVisible();
      await expect(page.getByText(copy.deletedMessage, { exact: true })).toBeVisible();
      await expect(page.getByText('Message from the remaining participant', { exact: true })).toBeVisible();
      const unavailableHint = locale === 'tr' ? 'Mesajlaşma kullanılamıyor.' : locale === 'ar' ? 'المراسلة غير متاحة.' : 'Messaging is unavailable.';
      await expect(page.getByText(unavailableHint, { exact: true })).toBeVisible();
      if (locale === 'tr') await expect(page.getByText('Messaging is unavailable.')).toHaveCount(0);
      await page.screenshot({ path: path.resolve('docs/testing/account-deletion/screenshots/chat-deleted-' + locale + '.png'), fullPage: true, animations: 'disabled' });
    }
  } finally { try { await page.close(); } finally { await app.stop(); } }
});

test('renders three-language deletion notices for posts, comments, reviews and the actionable admin conflict queue', async ({ browser }) => {
  test.setTimeout(120000);
  const app = await isolatedApp({ client: true });
  const screenshots = path.resolve('docs/testing/account-deletion/screenshots');
  mkdirSync(screenshots, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  try {
    const login = async (email: string) => (await page.request.post(app.origin + '/api/auth/login',
      { data: { email, password: LOCAL_SEED_PASSWORD } })).json();
    const buyer = await login('buyer1@local.le3eb.invalid');
    const buyer2 = await login('buyer2@local.le3eb.invalid');
    const peer = await login('pubg@local.le3eb.invalid');
    const companion = app.state().companions.find((c: { userId: string }) => c.userId === peer.user.id);
    const auth = (token: string) => ({ Authorization: 'Bearer ' + token });

    // Create a post by buyer1, a peer post with a peer comment and buyer1's comment, plus a buyer1 review on companion.
    const postRes = await page.request.post(app.origin + '/api/community/posts', {
      headers: auth(buyer.token),
      multipart: { metadata: JSON.stringify({ clientId: '11111111-1111-4111-8111-111111111111', content: 'Secret post text to delete', gameId: null }) },
    });
    expect(postRes.status()).toBe(201);
    expect((await postRes.json()).id).toBeTruthy();
    // Buyer1 also comments on a peer's post; that post stays and only buyer1's comment disappears.
    const peerPostRes = await page.request.post(app.origin + '/api/community/posts', {
      headers: auth(peer.token),
      multipart: { metadata: JSON.stringify({ clientId: '44444444-4444-4444-8444-444444444444', content: 'Peer post with deleted comment', gameId: null }) },
    });
    expect(peerPostRes.status()).toBe(201);
    const post = await peerPostRes.json();
    expect((await page.request.post(app.origin + `/api/community/posts/${post.id}/comments`, {
      headers: auth(peer.token),
      data: { clientId: '22222222-2222-4222-8222-222222222222', content: 'Remaining peer reply on post' },
    })).status()).toBe(201);
    expect((await page.request.post(app.origin + `/api/community/posts/${post.id}/comments`, {
      headers: auth(buyer.token),
      data: { clientId: '33333333-3333-4333-8333-333333333333', content: 'Secret comment text to delete' },
    })).status()).toBe(201);

    // Finalize buyer1 deletion AND create a request-phase asset conflict for buyer2 for the admin queue.
    await app.restart({}, () => {
      const fixture = app.state();
      fixture.orders.push({
        id: 'ord_e2e_review', userId: buyer.user.id, companionId: companion.id, serviceName: companion.gameName,
        quantity: 1, unitPrice: 10, totalPrice: 10, status: 'COMPLETED', settlementDone: true, fundingStatus: 'SPENT', createdAt: 1,
      });
      fixture.reviews.unshift({
        id: 'rev_e2e_deleted', orderId: 'ord_e2e_review', userId: buyer.user.id, companionId: companion.id,
        rating: 5, content: 'Secret review text to delete', status: 'APPROVED', createdAt: 2, updatedAt: 2,
      });
      const svc = createAccountDeletion(fixture, () => {});
      svc.request(buyer.user.id, true, Date.now() - COOLING_MS - 1000);
      // Seed an execution-phase conflict on buyer2 by changing balance after request.
      const ledger = createAssetLedgerService(fixture, () => {});
      const userId = buyer2.user.id;
      ledger.recordAdminAdjust({ userId, coinDelta: 150, coinBucket: 'PURCHASED', diamondDelta: 40, reason: 'fixture' });
      ledger.recordRewardGrant({ userId, amount: 50, rewardId: 'seed', description: 'fixture' });
      svc.request(userId, true, Date.now() - COOLING_MS - 1000);
      ledger.recordAdminAdjust({ userId, coinDelta: 50, coinBucket: 'PURCHASED', reason: 'conflict' });
      writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(fixture));
    });

    await page.addInitScript(({ token, key }) => {
      localStorage.setItem(key, token);
      if (!localStorage.getItem('le3eb_locale')) localStorage.setItem('le3eb_locale', 'en');
    }, { token: peer.token, key: BUSINESS_TOKEN_KEY });
    await page.goto(app.origin);

    for (const locale of ['en', 'ar', 'tr']) {
      const copy = accountDeletionCopy(locale);
      await page.evaluate(value => localStorage.setItem('le3eb_locale', value), locale);
      await page.goto(app.origin);
      await page.getByRole('button', { name: locale === 'ar' ? 'المجتمع' : locale === 'tr' ? 'Topluluk' : 'Community', exact: true }).click();
      // The deleted account's post and its comments are gone, with no placeholder; other posts still show.
      await expect(page.getByText('Peer post with deleted comment', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Secret post text to delete')).toHaveCount(0);
      await expect(page.getByText(copy.deletedPost, { exact: true })).toHaveCount(0);
      await page.getByText('Peer post with deleted comment', { exact: true }).first().click();
      await expect(page.getByText('Remaining peer reply on post', { exact: true })).toBeVisible();
      await expect(page.getByText(copy.deletedComment, { exact: true })).toHaveCount(0);
      await expect(page.getByText('Secret comment text to delete')).toHaveCount(0);
      await page.screenshot({ path: path.join(screenshots, `content-deleted-${locale}.png`), fullPage: true, animations: 'disabled' });
    }

    // Verify deleted review body notice on the companion profile (English).
    await page.evaluate(() => localStorage.setItem('le3eb_locale', 'en'));
    const companionApi = await (await page.request.get(app.origin + `/api/companions/${companion.id}`, { headers: auth(peer.token) })).json();
    expect(companionApi.reviews.find((r: { id: string }) => r.id === 'rev_e2e_deleted')).toMatchObject({
      content: '', accountDeleted: true, rating: 5,
    });

    // Verify actionable admin conflict queue UI in /admin.
    const adminFresh = await login('admin@local.le3eb.invalid');
    const adminPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    adminPage.setDefaultTimeout(15000);
    try {
      await adminPage.addInitScript(({ token, key, uiKey }) => {
        localStorage.setItem(key, token);
        localStorage.setItem('le3eb_locale', 'zh-CN');
        sessionStorage.setItem(uiKey, '1');
      }, { token: adminFresh.token, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY });
      await adminPage.goto(app.origin + '/admin');
      await adminPage.getByRole('button', { name: /Risk Events|风控事件/i }).first().click();
      const conflictQueue = adminPage.getByRole('region', { name: '账号注销冲突审核队列' });
      await expect(conflictQueue.getByRole('heading', { name: '账号注销冲突审核队列' })).toBeVisible();
      await expect(conflictQueue).toContainText(`用户 ID：${buyer2.user.id}`);
      await expect(conflictQueue).toContainText('阶段：执行阶段');
      await expect(conflictQueue).toContainText('原因：申请后资产有变动');
      await expect(conflictQueue).toContainText('下一步处理指引');
      await expect(conflictQueue).not.toContainText(/Phase:|DELETION_ASSETS_CHANGED|Reconciliation required/);
      await expect(conflictQueue.getByRole('button', { name: '待对账后重试' })).toBeDisabled();
      await expect(conflictQueue.getByRole('button', { name: '核对用户资产' })).toBeEnabled();
      await expect(conflictQueue.getByRole('button', { name: '前往财务对账' })).toBeEnabled();
      await adminPage.screenshot({ path: path.join(screenshots, 'admin-conflict-queue.png'), fullPage: true, animations: 'disabled' });
      // Clickable reconciliation entry opens the user asset detail modal.
      await conflictQueue.getByRole('button', { name: '核对用户资产' }).click();
      await expect(adminPage.getByRole('dialog')).toBeVisible();
      await expect(adminPage.getByRole('dialog')).toContainText(buyer2.user.email);
      await expect(adminPage.getByRole('dialog')).toContainText('已购金币 200 · 赠送金币 50');
    } finally {
      await adminPage.close();
    }
  } finally {
    await context.close();
    await app.stop();
  }
});
