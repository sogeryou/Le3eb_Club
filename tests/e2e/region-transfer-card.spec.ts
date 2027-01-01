import { reviewedAdjust } from '../helpers/financeReview.js';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { regionCardCopy, type RegionCardLanguage } from '../../admin/regionTransferCopy';

// Explicit acceptance text for the readable rate, independent of the production copy lookup.
const reviewed: Record<RegionCardLanguage, { rate: string; basis: [string, string]; route: [string, string] }> = {
  en: { rate: '1 coin in the Arabic region = 0.635 coins in the Turkish region',
    basis: ['Arabic region: 1 USD = 100 coins', 'Turkish region: 2 USD = 127 coins'], route: ['Arabic region', 'Turkish region'] },
  ar: { rate: '1 عملة في المنطقة العربية = 0.635 عملة في المنطقة التركية',
    basis: ['المنطقة العربية: 1 USD = 100 عملة', 'المنطقة التركية: 2 USD = 127 عملة'], route: ['المنطقة العربية', 'المنطقة التركية'] },
  tr: { rate: 'Arapça bölgesi için 1 jeton = Türkçe bölgesi için 0.635 jeton',
    basis: ['Arapça bölgesi: 1 USD = 100 jeton', 'Türkçe bölgesi: 2 USD = 127 jeton'], route: ['Arapça bölgesi', 'Türkçe bölgesi'] },
  zh: { rate: '1 阿语区金币 = 0.635 土语区金币',
    basis: ['阿语区：1 USD = 100 金币', '土语区：2 USD = 127 金币'], route: ['阿语区', '土语区'] },
};
const reasons: Record<RegionCardLanguage, string> = {
  en: 'Account and assets verified', ar: 'تم التحقق من الحساب والأرصدة', tr: 'Hesap ve bakiyeler doğrulandı', zh: '已核对账号与资产',
};
const isolates = /[\u2066\u2068\u2069]/g;

test('operator transfer card: readable rate, a reason for each failure, and four languages', async ({ browser }, info) => {
  test.setTimeout(300000);
  // The Turkish region sells 2 USD for 127 coins after the channel fee, so the card has a real rate to explain.
  const app = await isolatedApp({ secondReviewer: true, client: true, startupTimeoutMs: 45000,
    env: { REGION_PRICES_JSON: JSON.stringify({ tr: { rechargeAmountsUsd: [5, 2], coinsPerUsd: 67, sandboxChannelFeeUsd: 0.1 } }) } });
  const evidence = process.env.REGION_CAPTURE_EVIDENCE ? path.join(process.cwd(), 'docs/testing/region-transfer-card') : info.outputPath('card');
  mkdirSync(evidence, { recursive: true });
  const api = await browser.newContext();
  try {
    const login = async (email: string) => {
      const result = await api.request.post(app.origin + '/api/auth/login', { data: { email, password: LOCAL_SEED_PASSWORD } });
      expect(result.ok()).toBe(true); return (await result.json()).token as string;
    };
    const admin = await login('admin@local.le3eb.invalid');
    const post = async (token: string, url: string, data: object) => {
      const result = await api.request.post(app.origin + url, { headers: { Authorization: 'Bearer ' + token }, data });
      expect(result.ok(), url + ' ' + result.status()).toBe(true); return result.json();
    };
    const adjust = (id: string, coinDelta: number, diamondDelta = 0) =>
      reviewedAdjust(app.origin, admin, id, { coinDelta, diamondDelta, reason: 'Disposable screenshot fixture only' });

    // buyer 1: 100 coins and 20 diamonds, nothing pending.
    await adjust('local_buyer_1', 100, 20);
    // buyer 2: an order waiting for acceptance.
    const buyer2 = await login('buyer2@local.le3eb.invalid');
    await adjust('local_buyer_2', 50);
    await post(buyer2, '/api/orders', { companionId: 'local_cp_pubg', quantity: 1, requestId: 'card-open-order-1' });
    // free fire player: spent a top-up on a gift, then the top-up was charged back, which leaves refund debt.
    const debtor = await login('freefire@local.le3eb.invalid');
    const policy = await (await api.request.get(app.origin + '/api/money/policy')).json();
    const pkg = (await (await api.request.get(app.origin + '/api/recharge/packages', { headers: { Authorization: 'Bearer ' + debtor } })).json())[0];
    const recharge = await post(debtor, '/api/recharge/create', { packageId: pkg.id, paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    await post(debtor, '/api/recharge/verify', { orderId: recharge.id, transactionId: 'card_cb_tx_01', status: 'SUCCESS', receipt: 'sandbox-ok' });
    await post(debtor, '/api/gifts/send', { companionId: 'local_cp_fc', giftId: 'star', unitPrice: 20, quantity: 2, requestId: randomUUID() });
    await post(admin, '/api/recharge/chargeback', { transactionId: 'card_cb_tx_01' });

    const open = async (language: RegionCardLanguage, viewport: { width: number; height: number }) => {
      // Chinese has no app locale: the console shows it to a Chinese browser.
      const context = await browser.newContext({ viewport, locale: language === 'zh' ? 'zh-CN' : 'en-US' });
      await context.addInitScript(({ key, token, saved }) => {
        localStorage.setItem(key, token); sessionStorage.setItem('business_ui_authenticated', '1');
        if (saved) localStorage.setItem('le3eb_locale', saved);
      }, { key: BUSINESS_TOKEN_KEY, token: admin, saved: language === 'zh' ? '' : language });
      const page = await context.newPage(); page.setDefaultTimeout(15000);
      await page.goto(app.origin + '/admin');
      const c = regionCardCopy[language];
      const card = page.locator('details').filter({ has: page.getByText(c.admin, { exact: true }) });
      await card.locator('summary').click(); // folded by default outside user management
      const form = card.locator('fieldset');
      await expect(form.locator('legend')).toHaveText(c.transfer);
      await expect(page.locator('html')).toHaveAttribute('dir', language === 'ar' ? 'rtl' : 'ltr');
      return { context, page, form, c };
    };
    const fill = async (form: Locator, language: RegionCardLanguage, id: string) => {
      const c = regionCardCopy[language];
      await form.getByLabel(c.search).fill(id);
      await form.getByLabel(c.user, { exact: true }).selectOption(id);
      await form.getByLabel(c.target).selectOption('tr');
      await form.getByLabel(c.reason).fill(reasons[language]);
    };
    const text = async (locator: Locator) => (await locator.innerText()).replace(isolates, '');
    const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

    for (const language of ['en', 'ar', 'tr', 'zh'] as const) {
      const { context, page, form, c } = await open(language, { width: 1280, height: 1200 });
      const failure = form.getByRole('alert'); const box = form.locator('div.rounded-lg');
      try {
        // Refund debt blocks the preview and says so.
        await fill(form, language, 'local_player_ff');
        await form.getByRole('button', { name: c.preview }).click();
        await expect(failure).toHaveText(c.errors.REGION_BALANCE_INVALID);
        await expect(box).toHaveCount(0);
        await form.screenshot({ path: path.join(evidence, 'failed-debt-' + language + '.png') });

        // An unfinished order blocks the preview with a different reason.
        await fill(form, language, 'local_buyer_2');
        await form.getByRole('button', { name: c.preview }).click();
        await expect(failure).toHaveText(c.errors.REGION_ASSETS_PENDING);
        await form.screenshot({ path: path.join(evidence, 'failed-pending-' + language + '.png') });

        // A clean account previews: coin amounts come from the API, the rate is explained with both price bases.
        await fill(form, language, 'local_buyer_1');
        await expect(form).toContainText(c.selected + ': [LOCAL] Buyer 1 · local_buyer_1 · ' + c.currentRegion + ': ' + c.names.ar);
        await form.getByRole('button', { name: c.preview }).click();
        const arrow = language === 'ar' ? '←' : '→';
        await expect(box).toContainText(reviewed[language].route.join(` ${arrow} `));
        await expect(box).toContainText(c.coins + ` 100 ${arrow} 63`);
        await expect(box).toContainText(c.clearDiamonds + ` 20 ${arrow} 0`);
        const shown = await text(box);
        expect(shown).toContain(reviewed[language].rate);
        expect(shown).toContain(c.roundedDown);
        for (const line of reviewed[language].basis) expect(shown).toContain(line);
        expect(shown).not.toContain('127/200');
        // The old region sits where reading starts: left in LTR, right in Arabic.
        const [from, to] = await Promise.all([0, 1].map(async index => (await box.locator('p').first().locator('bdi').nth(index).boundingBox())!.x));
        expect(language === 'ar' ? from > to : from < to).toBe(true);
        await expect(failure).toHaveCount(0);
        await form.screenshot({ path: path.join(evidence, 'preview-' + language + '.png') });

        // The account changes after the preview: confirming is refused and nothing moves.
        await adjust('local_buyer_1', 1);
        await form.getByRole('button', { name: c.confirm }).click();
        await expect(failure).toHaveText(c.errors.REGION_ASSETS_CHANGED);
        await expect(box).toHaveCount(0);
        await form.screenshot({ path: path.join(evidence, 'failed-changed-' + language + '.png') });
        await adjust('local_buyer_1', -1);

        // An expired preview: the server gets the past expiry the browser was handed and refuses it.
        await page.route('**/transfer/preview', async route => {
          const response = await route.fetch(); const body = await response.json();
          await route.fulfill({ response, json: { ...body, expiresAt: Date.now() - 1000 } });
        });
        await form.getByLabel(c.reason).fill(reasons[language] + ' 2');
        await form.getByRole('button', { name: c.preview }).click();
        await expect(box).toBeVisible();
        await form.getByRole('button', { name: c.confirm }).click();
        await expect(failure).toHaveText(c.errors.REGION_REQUEST_EXPIRED);
        await form.screenshot({ path: path.join(evidence, 'failed-expired-' + language + '.png') });
        await page.unroute('**/transfer/preview');

        // A code the card does not know keeps the generic advice and shows the code.
        await page.route('**/transfer/preview', route => route.fulfill({ status: 409, json: { error: { code: 'REGION_SOMETHING_NEW', message: 'x' } } }));
        await form.getByLabel(c.reason).fill(reasons[language]);
        await form.getByRole('button', { name: c.preview }).click();
        await expect(failure).toHaveText(c.failed + ' (REGION_SOMETHING_NEW)');
        await page.unroute('**/transfer/preview');
        expect(await fits(page)).toBe(true);
      } finally { await context.close(); }
    }
    // Every refused attempt above left the account where it was.
    const buyer1 = await login('buyer1@local.le3eb.invalid');
    const mine = async (url: string) => (await api.request.get(app.origin + url, { headers: { Authorization: 'Bearer ' + buyer1 } })).json();
    expect((await mine('/api/regions/me')).region).toBe('ar');
    expect((await mine('/api/wallet/balance')).availableCoins).toBe(100);

    // Arabic on a phone: a long Latin name stays readable in the user field and the card does not scroll sideways.
    await post(admin, '/api/admin/operations/users/local_buyer_1/profile', { username: 'Local Buyer Longest Name' });
    const { context, page, form, c } = await open('ar', { width: 390, height: 1500 });
    try {
      await fill(form, 'ar', 'local_buyer_1');
      const summary = form.locator('p').filter({ hasText: c.selected });
      await expect(summary).toContainText('Local Buyer Longest Name');
      await expect(summary).toContainText('local_buyer_1');
      await expect(summary).toContainText(c.currentRegion + ': ' + c.names.ar);
      const option = await form.getByLabel(c.user, { exact: true }).locator('option:checked').textContent();
      expect(option?.replace(isolates, '')).toBe('Local Buyer Longest Name · local_buyer_1');
      await form.getByRole('button', { name: c.preview }).click();
      const box = form.locator('div.rounded-lg');
      await expect(box).toContainText('100 ← 63');
      expect(await text(box)).toContain(reviewed.ar.rate);
      const [from, to] = await Promise.all([0, 1].map(async index => (await box.locator('p').first().locator('bdi').nth(index).boundingBox())!.x));
      expect(from).toBeGreaterThan(to);
      expect(await fits(page)).toBe(true);
      await form.screenshot({ path: path.join(evidence, 'mobile-ar-preview.png') });
      await form.getByLabel(c.user, { exact: true }).screenshot({ path: path.join(evidence, 'mobile-ar-user-field.png') });

      await fill(form, 'ar', 'local_player_ff');
      await form.getByRole('button', { name: c.preview }).click();
      await expect(form.getByRole('alert')).toHaveText(c.errors.REGION_BALANCE_INVALID);
      expect(await fits(page)).toBe(true);
      await form.screenshot({ path: path.join(evidence, 'mobile-ar-failed-debt.png') });

      // The happy path still completes from the card.
      await fill(form, 'ar', 'local_buyer_1');
      await form.getByRole('button', { name: c.preview }).click();
      await form.getByRole('button', { name: c.confirm }).click();
      await expect(form.getByRole('status')).toHaveText(c.done);
    } finally { await context.close(); }
    expect((await mine('/api/regions/me')).region).toBe('tr');
    expect((await mine('/api/wallet/balance')).availableCoins).toBe(63);
  } finally { await api.close(); await app.stop(); }
});
