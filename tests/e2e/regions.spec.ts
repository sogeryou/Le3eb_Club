import { expect, test } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { welcomeCopy } from '../../client/components/auth/welcomeCopy';
import { regionCopy } from '../../client/components/RegionChangePanel';

// Explicit acceptance text, independent of the production copy lookup.
const reviewedCopy = {
  en: { country: 'Country', names: ['Arabic region', 'Turkish region', 'International region'], purchased: 'Purchased coins', gifted: 'Gifted coins',
    first: 'Gifted coins are spent first.',
    spendingPaused: 'Spending paused',
    split: (p: number, g: number) => `Purchased ${p} · Gifted ${g}`,
    debtLine: (n: number) => `You owe ${n} coins. New top-ups repay it automatically; spending is paused until then.`,
    debtNotice: (n: number) => `Due to a refund, your purchased coins are short by ${n}. All spending (including gifted coins) is paused until repaid.`,
    confirmOrder: 'Confirm order', placeOrder: 'Place order', play: 'Play',
    diamondLabel: 'Unwithdrawn diamonds · cleared on approval with explicit waiver',
    operations: 'After approval, purchased coins are kept and gifted coins are cleared. Unwithdrawn diamonds are cleared on approval only with the user’s explicit waiver; existing prerequisites still apply. Requests with unfinished orders cannot be approved.' },
  ar: { country: 'البلد', names: ['المنطقة العربية', 'المنطقة التركية', 'المنطقة الدولية'], purchased: 'العملات المشتراة', gifted: 'عملات الهدايا',
    first: 'تُستهلك عملات الهدايا أولًا.',
    spendingPaused: 'تم إيقاف الإنفاق',
    split: (p: number, g: number) => `مشتراة ${p} · هدايا ${g}`,
    debtLine: (n: number) => `عليك ${n} عملة مستحقة. يُسدَّد تلقائيًا من الشحن الجديد، والإنفاق متوقف حتى السداد.`,
    debtNotice: (n: number) => `بسبب الاسترداد، يوجد عجز قدره ${n} في العملات المشتراة. تم إيقاف جميع عمليات الإنفاق (بما في ذلك عملات الهدايا) حتى سداد العجز.`,
    confirmOrder: 'تأكيد الطلب', placeOrder: 'إرسال الطلب', play: 'العب',
    diamondLabel: 'ألماس غير مسحوب · يُصفّر عند الموافقة بعد التنازل الصريح',
    operations: 'بعد الموافقة تُحفظ العملات المشتراة وتُحذف عملات الهدايا. يُصفّر الألماس غير المسحوب عند الموافقة فقط بعد تنازل المستخدم الصريح، مع بقاء الشروط المسبقة الحالية. لا يمكن الموافقة على تغيير المنطقة مع وجود طلبات غير مكتملة.' },
  tr: { country: 'Ülke', names: ['Arapça bölgesi', 'Türkçe bölgesi', 'Uluslararası bölge'], purchased: 'Satın alınan jeton', gifted: 'Hediye jeton',
    first: 'Önce hediye jetonlar harcanır.',
    spendingPaused: 'Harcama durduruldu',
    split: (p: number, g: number) => `Satın alınan ${p} · Hediye ${g}`,
    debtLine: (n: number) => `${n} jeton borcunuz var. Yeni yüklemeler borcu otomatik kapatır; o zamana kadar harcama durur.`,
    debtNotice: (n: number) => `İade nedeniyle satın alınan jeton bakiyenizde ${n} açık var. Açık kapatılana kadar tüm harcamalar (hediye jetonlar dahil) durduruldu.`,
    confirmOrder: 'Siparişi onayla', placeOrder: 'Sipariş Ver', play: 'Oyna',
    diamondLabel: 'Çekilmemiş elmas · onayda açık feragatle sıfırlanır',
    operations: 'Onaydan sonra satın alınan jetonlar korunur ve hediye jetonlar silinir. Çekilmemiş elmaslar onayda yalnızca kullanıcının açık feragatiyle sıfırlanır; mevcut ön koşullar geçerlidir. Tamamlanmamış sipariş varsa istek onaylanamaz.' },
} as const;

test('real country registration, asset consent, operations review and purchased debt screens in ar/tr/en', async ({ browser }, info) => {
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
      const copy = welcomeCopy[locale]; const c = regionCopy[locale]; const reviewed = reviewedCopy[locale];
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
        await expect(page.getByLabel(reviewed.country)).toBeVisible();
        await page.getByLabel(reviewed.country).selectOption('SY');
        await page.screenshot({ path: path.join(evidence, 'registration-' + locale + '.png'), fullPage: true });

        await page.evaluate(({ key, token }) => localStorage.setItem(key, token), { key: BUSINESS_TOKEN_KEY, token: buyer });
        await page.goto(app.origin);
        await page.getByRole('button', { name: locale === 'ar' ? 'أنا' : locale === 'tr' ? 'Profilim' : 'Me', exact: true }).click();
        await page.getByRole('button', { name: locale === 'ar' ? 'المحفظة' : locale === 'tr' ? 'Cüzdan' : 'Wallet', exact: true }).click();
        // One line under the balance: purchased · gifted; no spending-order hint or sandbox box.
        await expect(page.getByText(reviewed.split(70, 30), { exact: true })).toBeVisible();
        await expect(page.getByText(reviewed.first, { exact: true })).toHaveCount(0);
        await expect(page.getByText(c.purchased, { exact: false })).toHaveCount(0);
        await expect(page.getByText(c.gifted, { exact: false })).toHaveCount(0);
        await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
        await page.screenshot({ path: path.join(evidence, 'wallet-' + locale + '.png'), fullPage: true });
        await page.goto(app.origin);
        await page.getByRole('button', { name: locale === 'ar' ? 'أنا' : locale === 'tr' ? 'Profilim' : 'Me', exact: true }).click();
        await page.getByRole('button', { name: locale === 'ar' ? 'الإعدادات' : locale === 'tr' ? 'Ayarlar' : 'Settings', exact: true }).click();
        // The region change form lives on its own page under Settings › Account.
        await expect(page.getByRole('region', { name: c.title })).toHaveCount(0);
        await page.getByRole('button', { name: c.title, exact: true }).click();
        await expect(page.getByRole('heading', { name: c.title, level: 1 })).toBeVisible();
        const panel = page.getByRole('region', { name: c.title });
        await expect(panel.getByText(c.purchased, { exact: true })).toBeVisible();
        await expect(panel.getByText(c.gifted, { exact: true })).toBeVisible();
        await expect(panel.getByText(c.current + ': ' + reviewed.names[0], { exact: true })).toBeVisible();
        await expect(panel.getByLabel(c.target).locator('option')).toHaveText([reviewed.names[1], reviewed.names[2]]);
        await panel.getByLabel(c.target).selectOption('tr');
        await expect(panel.getByLabel(c.target)).toHaveValue('tr');
        await expect(panel).not.toContainText(/\b(?:ar|tr|en)\b/);
        await panel.getByLabel(c.reason, { exact: true }).fill('Local test: join Turkish community');
        await panel.getByLabel(c.consent).check(); await panel.getByLabel(c.waive).check();
        await panel.screenshot({ path: path.join(evidence, 'request-' + locale + '.png') });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        if (locale === 'tr') {
          await panel.getByRole('button', { name: c.submit }).click();
          await expect(panel.getByRole('status')).toContainText(c.pending);
          await expect(panel.getByRole('status')).toContainText(reviewed.names[1]);
        }
      } finally { await context.close(); }
    }
    for (const locale of ['ar', 'en', 'tr'] as const) {
      const c = regionCopy[locale]; const reviewed = reviewedCopy[locale]; const context = await browser.newContext({ viewport: { width: 1280, height: 1500 } });
      try {
        await context.addInitScript(({ key, token, language }) => { localStorage.setItem(key, token); sessionStorage.setItem('business_ui_authenticated', '1'); localStorage.setItem('le3eb_locale', language); }, { key: BUSINESS_TOKEN_KEY, token: admin, language: locale });
        const page = await context.newPage(); await page.goto(app.origin + '/admin');
        const panel = page.locator('details').filter({ has: page.getByText(c.admin, { exact: true }) });
        await expect(panel.getByText('Local test: join Turkish community', { exact: false })).toBeVisible();
        await expect(panel.getByRole('heading', { level: 3 })).toContainText(reviewed.names[0] + ' → ' + reviewed.names[1]);
        await expect(panel.getByLabel(c.target).locator('option')).toHaveText([c.all, ...reviewed.names, c.unplaced]);
        await expect(panel.getByText(reviewed.operations, { exact: true })).toBeVisible();
        await expect(panel.getByText(reviewed.diamondLabel, { exact: true })).toHaveCount(2);
        await expect(panel.getByText(c.notice, { exact: true })).toHaveCount(0);
        await expect(panel).not.toContainText(/\b(?:ar|tr|en)\b/);
        await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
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

    // Exercise chargeback purchased debt: buyer2 spends purchased coins, keeps gifted coins, gets charged back -> blocked from spending & visible in Admin UI.
    const buyer2 = await login('buyer2@local.le3eb.invalid');
    const policy = await (await api.request.get(app.origin + '/api/money/policy')).json();
    const pkgs = await (await api.request.get(app.origin + '/api/recharge/packages')).json();
    const pkg = pkgs[0];
    const rc = await (await api.request.post(app.origin + '/api/recharge/create', {
      headers: { Authorization: 'Bearer ' + buyer2 }, data: { packageId: pkg.id, paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId },
    })).json();
    const cbTx = 'e2e_cb_tx_01';
    expect((await api.request.post(app.origin + '/api/recharge/verify', {
      headers: { Authorization: 'Bearer ' + buyer2 }, data: { orderId: rc.id, transactionId: cbTx, status: 'SUCCESS', receipt: 'sandbox-ok' },
    })).ok()).toBe(true);
    const spend = await api.request.post(app.origin + '/api/orders', {
      headers: { Authorization: 'Bearer ' + buyer2 }, data: { companionId: 'local_cp_pubg', quantity: 2, requestId: 'e2e-debt-spend-1' },
    });
    expect(spend.status()).toBe(201);
    const debtAmount = (await spend.json()).totalPrice as number;
    expect((await api.request.post(app.origin + '/api/admin/operations/users/local_buyer_2/wallet-adjust', {
      headers: { Authorization: 'Bearer ' + admin }, data: { coinDelta: 30, diamondDelta: 0, coinBucket: 'GIFTED', reason: 'E2E gift before chargeback' },
    })).ok()).toBe(true);
    expect((await api.request.post(app.origin + '/api/recharge/chargeback', {
      headers: { Authorization: 'Bearer ' + admin }, data: { transactionId: cbTx },
    })).ok()).toBe(true);
    const blocked = await api.request.post(app.origin + '/api/orders', {
      headers: { Authorization: 'Bearer ' + buyer2 }, data: { companionId: 'local_cp_pubg', quantity: 1, requestId: 'e2e-debt-blocked-1' },
    });
    expect(blocked.status()).toBe(409);
    expect((await blocked.json()).error.code).toBe('WALLET_PURCHASED_DEBT_BLOCKED');

    const debtCtx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
    try {
      await debtCtx.addInitScript(({ key, token }) => {
        localStorage.setItem(key, token); sessionStorage.setItem('business_ui_authenticated', '1'); localStorage.setItem('le3eb_locale', 'zh-CN');
      }, { key: BUSINESS_TOKEN_KEY, token: admin });
      const page = await debtCtx.newPage(); await page.goto(app.origin + '/admin');
      await page.getByRole('button', { name: /User Management|用户管理/ }).first().click();
      const row = page.locator('tr').filter({ hasText: 'local_buyer_2' });
      await expect(row).toContainText(`已购金币 -${debtAmount} · 赠送金币 30`);
      await expect(row).toContainText(`已购金币欠额 ${debtAmount}`);
      await row.getByRole('button', { name: '详情' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toContainText(`已购金币 -${debtAmount} · 赠送金币 30`);
      await expect(dialog).toContainText(`已购金币欠额 ${debtAmount}`);
      await expect(dialog).toContainText('欠额补足前禁止一切消费（包括赠送金币）');
      await expect(dialog).not.toContainText(/Purchased coin|Spending is blocked/);
      await page.screenshot({ path: path.join(evidence, 'admin-debt-zh.png') });
    } finally { await debtCtx.close(); }

    // Trilingual user-side debt wallet (0 available coins + one debt line) and blocked order alert.
    for (const locale of ['ar', 'en', 'tr'] as const) {
      const reviewed = reviewedCopy[locale];
      const expectedNotice = reviewed.debtNotice(debtAmount);
      const userCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        await userCtx.addInitScript(({ key, token, language }) => {
          localStorage.setItem(key, token); localStorage.setItem('le3eb_locale', language);
        }, { key: BUSINESS_TOKEN_KEY, token: buyer2, language: locale });
        const page = await userCtx.newPage();
        await page.goto(app.origin);
        await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
        await page.getByRole('button', { name: locale === 'ar' ? 'أنا' : locale === 'tr' ? 'Profilim' : 'Me', exact: true }).click();
        await page.getByRole('button', { name: locale === 'ar' ? 'المحفظة' : locale === 'tr' ? 'Cüzdan' : 'Wallet', exact: true }).click();
        // A single line under the balance; no red banner, no badge, no red negative purchased balance.
        await expect(page.getByRole('alert')).toHaveText(reviewed.debtLine(debtAmount));
        await expect(page.getByText(reviewed.spendingPaused, { exact: true })).toHaveCount(0);
        await expect(page.getByText(expectedNotice)).toHaveCount(0);
        await expect(page.locator('span.text-5xl').first()).toHaveText('0');
        await expect(page.getByText(reviewed.split(0, 30), { exact: true })).toBeVisible();
        await expect(page.getByText(`-${debtAmount}`)).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: path.join(evidence, 'wallet-debt-' + locale + '.png'), fullPage: true });

        await page.goto(app.origin);
        await page.getByRole('heading', { name: '[LOCAL] FC Player', exact: true }).first().click();
        await page.getByRole('button', { name: reviewed.play, exact: true }).click();
        await page.getByRole('button', { name: reviewed.confirmOrder, exact: true }).click();
        const orderDialog = page.getByRole('dialog');
        await expect(orderDialog).toBeVisible();
        await expect(orderDialog.getByRole('alert')).toHaveText(expectedNotice);
        await expect(orderDialog).not.toContainText('WALLET_PURCHASED_DEBT_BLOCKED');
        await expect(orderDialog.getByRole('button', { name: reviewed.placeOrder, exact: true })).toBeDisabled();
        await page.screenshot({ path: path.join(evidence, 'order-debt-blocked-' + locale + '.png') });
      } finally { await userCtx.close(); }
    }
  } finally { await api.close(); await app.stop(); }
});
