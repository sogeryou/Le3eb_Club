import { expect as baseExpect, test, type Locator, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

// Prototype v4, last group: bottom sheets, confirm dialogs and the Figtree typeface.
const expect = baseExpect.configure({ timeout: 15_000 });
const COMPANION = '[LOCAL] PUBG Player';
const open = (page: Page) => page.locator('dialog[open]');
const named = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true }).first();

/** Every visible control inside the overlay is a 44px touch target. */
async function expectTargets(dialog: Locator, label: string) {
  const small = await dialog.evaluate(node => [...node.querySelectorAll<HTMLElement>('button, textarea, input:not(.sr-only), label:has(input)')]
    .map(el => ({ el, box: el.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 1 && box.height > 1 && (box.width < 44 || box.height < 44))
    .map(({ el, box }) => `${(el.getAttribute('aria-label') ?? el.innerText).trim().slice(0, 24)} ${Math.round(box.width)}x${Math.round(box.height)}`));
  expect(small, label + ' touch targets').toEqual([]);
}

test('sheets and confirm dialogs follow prototype v4 and work with keyboard, scrim and a small screen', async ({ browser, request }) => {
  test.setTimeout(300_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
  try {
    const auth = async (account: string) => {
      const login = await request.post(app.origin + '/api/auth/login', { data: { email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
      return { Authorization: 'Bearer ' + (await login.json()).token };
    };
    const post = async (url: string, headers: Record<string, string>, data?: unknown) => {
      const response = await request.post(app.origin + url, { headers, data });
      expect(response.ok(), url + ' ' + response.status()).toBeTruthy();
      return response.json();
    };
    const buyer = await auth('buyer1'), companion = await auth('pubg');
    const policy = await (await request.get(app.origin + '/api/money/policy')).json();
    const recharge = await post('/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    await post('/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'proto-v4-sheets-' + recharge.id, receipt: 'sandbox-ok', status: 'SUCCESS' });
    const fontRequests: string[] = [], external: string[] = [];
    const start = async (locale: string, size = { width: 360, height: 800 }) => {
      const page = await browser.newPage({ viewport: size });
      page.setDefaultTimeout(15_000);
      await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => { external.push(route.request().url()); return route.abort(); });
      page.on('request', req => { if (/\.woff2?(\?|$)/.test(req.url())) fontRequests.push(locale + ' ' + new URL(req.url()).pathname); });
      await page.addInitScript(({ token, key, loc }) => {
        localStorage.setItem(key, token);
        localStorage.setItem('le3eb_locale', loc);
      }, { token: buyer.Authorization.slice(7), key: BUSINESS_TOKEN_KEY, loc: locale });
      await page.goto(app.origin);
      await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
      return page;
    };

    // An order the buyer can confirm as completed, for the rating sheet.
    const setup = await start('en');
    const proofImage = await setup.screenshot({ type: 'png' });
    const order = await post('/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
    for (const [action, who] of [['accept', companion], ['start', companion], ['start', buyer]] as const) await post(`/api/orders/${order.id}/${action}`, who);
    const proof = await request.post(`${app.origin}/api/orders/${order.id}/submit-completion`, { headers: { ...companion, 'Content-Type': 'image/png' }, data: proofImage });
    expect(proof.ok()).toBeTruthy();
    await setup.close();

    const page = await start('en');

    // Typeface: Figtree in English, served from this origin.
    await expect(page.locator('nav')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('nav')!).fontFamily)).toMatch(/^"?Figtree/);
    expect(await page.evaluate(() => document.fonts.check('700 15px Figtree'))).toBe(true);

    // Status sheet: a bottom sheet above the tab bar; Escape and the scrim close it, focus goes back.
    await button(page, 'Me').click();
    const statusKey = button(page, 'Offline');
    await statusKey.click();
    const status = named(page, 'Adjust Status');
    await expect(status).toBeVisible();
    await expect(status.getByRole('button', { name: 'Offline', exact: true })).toHaveAttribute('aria-current', 'true');
    expect(await status.evaluate(node => node.contains(document.activeElement)), 'focus moves into the sheet').toBe(true);
    expect(await page.evaluate(() => {
      const bar = document.querySelector('nav')!.getBoundingClientRect();
      const hit = document.elementFromPoint(bar.left + bar.width / 2, bar.top + bar.height / 2);
      return !!hit?.closest('dialog[open]');
    }), 'the sheet covers the tab bar').toBe(true);
    // Once it has slid up, the sheet rests on the bottom edge at full width.
    await expect.poll(async () => { const box = (await status.boundingBox())!; return [Math.round(box.y + box.height), box.width].join(); }).toBe('800,360');
    await expectTargets(status, 'status sheet');
    await page.keyboard.press('Escape');
    await expect(status).toBeHidden();
    await expect(statusKey).toBeFocused();
    await statusKey.click();
    await page.mouse.click(180, 20);
    await expect(status).toBeHidden();
    await statusKey.click();
    await button(status, 'Cancel').click();
    await expect(status).toBeHidden();

    // Wallet history: the type filter is a pick list with Close; the date range opens the wheel above it.
    await button(page, 'Wallet').click();
    await button(page, 'History').click();
    const typeKey = button(page, 'Transaction type');
    await typeKey.click();
    const types = named(page, 'Transaction type');
    await expect(types.getByRole('button', { name: 'All Types', exact: true })).toHaveAttribute('aria-current', 'true');
    await expectTargets(types, 'type filter');
    await button(types, 'Income').click();
    await expect(types).toBeHidden();
    await typeKey.click();
    await expect(types.getByRole('button', { name: 'Income', exact: true })).toHaveAttribute('aria-current', 'true');
    await button(types, 'Close').click();
    await expect(types).toBeHidden();
    const dateKey = button(page, 'Date Range');
    await dateKey.click();
    const range = named(page, 'Date Range');
    const startRow = range.getByRole('button', { name: 'Start Date' });
    await startRow.click();
    const wheel = named(page, 'Start Date');
    await expect(wheel).toBeVisible();
    await expect(open(page)).toHaveCount(2);
    await expectTargets(wheel, 'date wheel');
    // The chosen row of each column rests in the middle band.
    const band = (await wheel.locator('[data-selected="true"]').evaluateAll(rows => rows.map(row => Math.round(row.getBoundingClientRect().top))));
    expect(new Set(band).size, 'selected year, month and day share one line: ' + band.join(',')).toBe(1);
    await page.keyboard.press('Escape');
    await expect(wheel).toBeHidden();
    await expect(range).toBeVisible();
    await expect(startRow).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(range).toBeHidden();
    await expect(dateKey).toBeFocused();
    await button(page, 'Back').click();
    await button(page, 'Back').click();

    // Rating opens as a sheet over the order; an empty review cannot be sent, a written one is saved.
    await button(page, 'Purchase History').click();
    await page.locator('article').filter({ hasText: 'Awaiting confirmation' }).first().getByRole('button').first().click();
    await button(page, 'Service Completed').click();
    await button(open(page).last(), 'Confirm').click();
    const rating = named(page, 'Rate this service');
    await expect(rating).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Order Details' })).toBeVisible();
    const submit = button(rating, 'Submit Review');
    await expect(submit).toBeDisabled();
    await expectTargets(rating, 'rating sheet');
    await rating.locator('label').filter({ has: rating.page().getByRole('radio', { name: '4 out of 5' }) }).click();
    await expect(rating.getByRole('radio', { name: '4 out of 5' })).toBeChecked();
    await rating.getByRole('textbox', { name: 'Your feedback' }).fill('Calm comms and good calls.');
    await expect(rating.getByText('26 / 500')).toBeVisible();
    await submit.click();
    await expect(rating).toBeHidden();
    await expect(page.getByText('Calm comms and good calls.', { exact: true })).toBeVisible();
    const reviews = await (await request.get(app.origin + '/api/reviews', { headers: buyer })).json();
    expect(JSON.stringify(reviews)).toContain('Calm comms and good calls.');
    await page.close();

    // Chat: the menu is a sheet with a red Block row, and the block confirmation has a red Confirm.
    const chat = await start('en');
    await chat.getByRole('heading', { name: COMPANION, exact: true }).first().click();
    await button(chat, 'Chat').click();
    const menuKey = button(chat, 'Chat options');
    await menuKey.click();
    const menu = named(chat, 'Chat options');
    const block = button(menu, 'Block');
    await expect(block).toHaveCSS('color', 'rgb(240, 69, 75)');
    await expectTargets(menu, 'chat menu');
    await block.click();
    const confirmBlock = named(chat, 'Confirm block?');
    await expect(confirmBlock).toBeVisible();
    await expect(menu).toBeHidden();
    await expect(button(confirmBlock, 'Confirm')).toHaveCSS('background-color', 'rgb(240, 69, 75)');
    await expect(confirmBlock.getByRole('heading')).toHaveCSS('text-align', 'start');
    await expect(confirmBlock.locator('svg')).toHaveCount(0);
    // Measured once the dialog has finished popping in.
    await expect.poll(async () => Math.round((await button(confirmBlock, 'Confirm').boundingBox())!.height)).toBe(48);
    await button(confirmBlock, 'Back').click();
    await expect(confirmBlock).toBeHidden();
    await chat.close();

    // 360x640 with the keyboard up: the report sheet scrolls inside itself and Submit stays reachable.
    const small = await start('en', { width: 360, height: 640 });
    await small.getByRole('heading', { name: COMPANION, exact: true }).first().click();
    await button(small, 'Profile options').click();
    await button(small, 'Report').click();
    const report = named(small, 'Report User');
    await expect(report).toBeVisible();
    await report.getByRole('button', { name: 'Harassment/Abuse' }).click();
    const details = report.getByRole('textbox');
    await details.fill('Repeated insults in voice chat.');
    await small.evaluate(() => { // a 300px keyboard shrinks the visual viewport, not the layout viewport
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, 'height', { configurable: true, get: () => window.innerHeight - 300 });
      Object.defineProperty(viewport, 'offsetTop', { configurable: true, get: () => 0 });
      viewport.dispatchEvent(new Event('resize'));
    });
    await expect.poll(async () => Math.round((await report.boundingBox())!.y + (await report.boundingBox())!.height)).toBe(340);
    expect((await report.boundingBox())!.y).toBeGreaterThanOrEqual(0);
    const send = button(report, 'Submit report');
    await send.scrollIntoViewIfNeeded();
    const sendBox = (await send.boundingBox())!;
    expect(sendBox.y).toBeGreaterThanOrEqual(0);
    expect(sendBox.y + sendBox.height).toBeLessThanOrEqual(340);
    await send.click();
    await expect(report).toBeHidden();
    await small.close();

    // Arabic and Turkish: the status sheet is translated; Arabic keeps its own typeface, Turkish loads latin-ext.
    for (const [locale, me, offline, title, rows, cancel] of [
      ['ar', 'أنا', 'غير متصل', 'تغيير الحالة', ['متصل', 'غير متصل', 'يلعب الآن', 'في استراحة'], 'إلغاء'],
      ['tr', 'Profilim', 'Çevrimdışı', 'Durumu Değiştir', ['Çevrimiçi', 'Çevrimdışı', 'Oyunda', 'Dinleniyor'], 'İptal'],
    ] as const) {
      const localized = await start(locale);
      await button(localized, me).click();
      await button(localized, offline).click();
      const sheet = named(localized, title);
      await expect(sheet).toBeVisible();
      await expect(sheet.getByRole('button')).toHaveText([...rows, cancel]);
      expect(await localized.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await localized.evaluate(() => document.fonts.ready);
      const family = await sheet.evaluate(node => getComputedStyle(node).fontFamily);
      if (locale === 'ar') expect(family).not.toContain('Figtree');
      else expect(family).toMatch(/^"?Figtree/);
      await localized.close();
    }
    expect(fontRequests.filter(row => row.startsWith('ar ') && row.includes('figtree')), 'Arabic does not download Figtree').toEqual([]);
    expect(fontRequests).toContain('en /figtree-latin.woff2');
    expect(fontRequests).toContain('tr /figtree-latin-ext.woff2');
    expect(external, 'no request leaves this origin').toEqual([]);
  } finally {
    await app.stop();
  }
});
