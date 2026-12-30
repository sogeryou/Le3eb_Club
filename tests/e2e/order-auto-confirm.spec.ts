import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test';
import { zhMessages } from '../../admin/zhMessages';
import { messages } from '../../client/i18n/messages';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { ticketCopy } from '../../client/original/ticketCopy';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * The 24-hour confirmation window as each side sees it, by real clicks against a disposable backend:
 * the deadline line for buyer and companion in three languages, its absence once the order is disputed,
 * the reminder and completion notifications opening the order, the page turning to Completed by itself at
 * the deadline, a review added afterwards, and the expiry time in the admin list and order details.
 *
 * Set ORDER_AUTO_CONFIRM_SCREENSHOTS=1 to keep the screenshots in qa-artifacts/order-auto-confirm.
 */
const expect = baseExpect.configure({ timeout: 15_000 });
const locales = ['en', 'ar', 'tr'] as const;
type Locale = typeof locales[number];
const day = 86_400_000;
const zone = 'Asia/Riyadh';
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM4sAAAAASUVORK5CYII=', 'base64');
/** 2026/12/31 21:04 on the phone's clock (UTC+3, no daylight saving). */
const orderTime = (at: number) => new Date(at + 3 * 3_600_000).toISOString().slice(0, 16).replace(/-/g, '/').replace('T', ' ');
const say = (locale: Locale, text: string, arabic?: string, vars?: Record<string, string | number>) => sourceCopy(locale, text, arabic, vars);
const buyerLine = (locale: Locale, at: number) => say(locale, 'Confirm by {0}. After that the order is confirmed automatically and the companion is paid.',
  'يُرجى التأكيد قبل {0}، وبعدها يُؤكَّد الطلب تلقائيًا ويُدفع للرفيق.', { 0: orderTime(at) });
const companionLine = (locale: Locale, at: number) => say(locale, 'The buyer has until {0} to confirm. After that the order is settled automatically.',
  'أمام المشتري حتى {0} للتأكيد، وبعدها تتم التسوية تلقائيًا.', { 0: orderTime(at) });
/** The page wraps the time in direction marks; compare the words only. */
const lineText = async (tab: Page) => (await tab.locator('[data-auto-confirm]').innerText()).replace(/[\u2066\u2069]/g, '');

test('the confirmation deadline shows to both sides, stops on a dispute, and the order completes by itself', async ({ page, browser }, info) => {
  test.setTimeout(900_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
  const evidence = process.env.ORDER_AUTO_CONFIRM_SCREENSHOTS ? path.resolve('qa-artifacts/order-auto-confirm') : info.outputPath('order-auto-confirm');
  try {
    const login = async (name: string) => {
      const response = await page.request.post(app.origin + '/api/auth/login', { data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
      expect(response.ok(), name).toBeTruthy();
      return (await response.json()).token as string;
    };
    const [buyer, pubg, fc, admin] = await Promise.all(['buyer1', 'pubg', 'fc', 'admin'].map(login));
    const api = async (url: string, token: string, data?: unknown) => {
      const response = await page.request.fetch(app.origin + '/api/' + url, { method: data === undefined ? 'GET' : 'POST', data,
        headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': randomUUID() } });
      expect(response.ok(), url + ' ' + response.status()).toBeTruthy();
      return response.json();
    };
    const policy = await api('money/policy', buyer);
    const charge = await api('recharge/create', buyer, { policyId: policy.policyId, packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY' });
    await api('recharge/verify', buyer, { orderId: charge.id, transactionId: randomUUID(), receipt: 'sandbox-ok', status: 'SUCCESS' });

    /** An order taken through service to the handed-in screenshot. */
    async function awaitingOrder(companion: string, player: string) {
      const { id } = await api('orders', buyer, { companionId: 'local_cp_' + companion, quantity: 1 });
      await api(`orders/${id}/accept`, player, {});
      await api(`orders/${id}/start`, buyer, {});
      await api(`orders/${id}/start`, player, {});
      const proof = await page.request.post(`${app.origin}/api/orders/${id}/submit-completion`, {
        headers: { Authorization: 'Bearer ' + player, 'Content-Type': 'image/png' }, data: image });
      expect(proof.ok(), 'proof').toBeTruthy();
      return await proof.json() as { id: string; autoConfirmAt: number };
    }
    /** Moves the deadline of the given orders while the server is stopped; the proof time moves with it. */
    const moveDeadline = (ids: string[], fromNow: number) => {
      let deadline = 0;
      return app.restart({}, () => {
        const state = app.state();
        deadline = Date.now() + fromNow;
        for (const order of state.orders.filter((o: { id: string }) => ids.includes(o.id))) {
          order.completionProof.submittedAt = deadline - day;
          order.autoConfirmAt = deadline;
        }
        writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
      }).then(() => deadline);
    };

    async function phone(browser: Browser, token: string, locale: Locale) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: zone });
      await context.addInitScript(({ token, storageKey, locale }) => {
        localStorage.setItem(storageKey, token);
        localStorage.setItem('le3eb_locale', locale);
      }, { token, storageKey: BUSINESS_TOKEN_KEY, locale });
      const tab = await context.newPage();
      await tab.goto(app.origin);
      await expect(tab.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
      return { context, tab };
    }
    /** Messages > bell > Order tab: the list of order notifications. */
    async function orderNotifications(tab: Page, locale: Locale) {
      await tab.getByRole('button', { name: messages[locale]['nav.im'], exact: true }).first().click();
      await tab.getByRole('button', { name: say(locale, 'Notifications', 'الإشعارات'), exact: true }).click();
      await expect(tab.locator('[data-view="NOTIFICATIONS"]')).toBeVisible();
      const orderTab = tab.getByRole('button', { name: say(locale, 'Order', 'الطلبات'), exact: true });
      // Let the page transition finish so the tab is not clicked mid-slide.
      let lastBox = '';
      await expect.poll(async () => {
        const box = JSON.stringify(await orderTab.boundingBox());
        const still = box === lastBox;
        lastBox = box;
        return still;
      }, { intervals: [200] }).toBe(true);
      await orderTab.click();
      // The underline slides on a JS animation; wait for it to rest under the selected tab.
      await expect.poll(() => tab.getByRole('group', { name: say(locale, 'Notifications', 'الإشعارات'), exact: true }).evaluate(group => {
        const selected = group.querySelector('button[aria-pressed="true"]')!.getBoundingClientRect();
        const line = group.querySelector('button[aria-pressed="true"] > span.bg-brand')?.getBoundingClientRect();
        return line ? `${Math.round(line.x - selected.x) + 0},${Math.round(line.width - selected.width) + 0}` : 'none';
      })).toBe('0,0');
      return tab.getByRole('region', { name: ticketCopy[locale].orderNotificationsLabel });
    }
    /** Taps the newest notification of one kind and lands on that order's page. */
    async function openFromNotification(tab: Page, locale: Locale, event: keyof typeof ticketCopy.en.orderNotificationTitles, orderId: string, shotName?: string) {
      const list = await orderNotifications(tab, locale);
      const row = list.getByRole('button').filter({ hasText: ticketCopy[locale].orderNotificationTitles[event] }).first();
      await expect(row).toBeVisible();
      // The reminder's own title is short enough to show whole in the list's single line, in every language.
      if (event === 'COMPLETION_REMINDER') expect(await row.locator('span.truncate').evaluate(node => node.scrollWidth <= node.clientWidth), locale + ' reminder title is not cut').toBe(true);
      if (shotName) await shot(tab, shotName);
      await row.click();
      await expect(tab.getByText(orderId, { exact: false }).first()).toBeVisible();
    }
    async function shot(target: Page, name: string) {
      expect(await target.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), name + ' fits the width').toBe(true);
      await target.screenshot({ path: path.join(evidence, name + '.png'), animations: 'disabled' });
    }
    const currentStep = (tab: Page) => tab.locator('li[aria-current="step"]');

    // 1. A disputed order loses the line. Only this order is waiting, so its notification is the newest.
    const disputed = await awaitingOrder('fc', fc);
    {
      const { context, tab } = await phone(browser, buyer, 'en');
      await openFromNotification(tab, 'en', 'AWAITING_COMPLETION', disputed.id);
      expect(await lineText(tab)).toBe(buyerLine('en', disputed.autoConfirmAt));
      await tab.getByRole('button', { name: 'Dispute Order', exact: true }).click();
      const dialog = tab.getByRole('dialog');
      await dialog.getByRole('textbox').fill('The match never took place.');
      await dialog.locator('input[type="file"]').setInputFiles({ name: 'evidence.png', mimeType: 'image/png', buffer: image });
      await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(tab.getByText('Coins stay on hold while support reviews the order.').first()).toBeVisible();
      await expect(tab.locator('[data-auto-confirm]')).toHaveCount(0);
      await shot(tab, 'en-04-disputed-no-deadline');
      await context.close();
    }

    // 2. Both sides read the deadline in three languages.
    const order = await awaitingOrder('pubg', pubg);
    expect(order.autoConfirmAt).toBeGreaterThan(Date.now() + day - 60_000);
    for (const locale of locales) {
      const mine = await phone(browser, buyer, locale);
      await openFromNotification(mine.tab, locale, 'AWAITING_COMPLETION', order.id);
      expect(await lineText(mine.tab)).toBe(buyerLine(locale, order.autoConfirmAt));
      await mine.tab.locator('[data-auto-confirm]').scrollIntoViewIfNeeded();
      await shot(mine.tab, `${locale}-01-buyer-deadline`);
      await mine.context.close();

      const theirs = await phone(browser, pubg, locale);
      await openFromNotification(theirs.tab, locale, 'AWAITING_COMPLETION', order.id);
      expect(await lineText(theirs.tab)).toBe(companionLine(locale, order.autoConfirmAt));
      await shot(theirs.tab, `${locale}-02-companion-deadline`);
      await theirs.context.close();
    }

    // 3. Operations see when it expires, in the list and in the order's details.
    const desk = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: zone });
    await desk.addInitScript(({ value, key, uiKey }) => {
      localStorage.setItem(key, value);
      localStorage.setItem('le3eb_locale', 'en');
      localStorage.setItem('le3eb_admin_locale', 'zh');
      sessionStorage.setItem(uiKey, '1');
    }, { value: admin, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY });
    const back = await desk.newPage();
    // The console writes every time as 2026/12/13 21:04, kept left to right.
    const adminTime = (at: number) => {
      const part = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date(at)).map(item => [item.type, item.value]));
      return `\u2066${part.year}/${part.month}/${part.day} ${part.hour}:${part.minute}\u2069`;
    };
    async function adminOrders() {
      await back.goto(app.origin + '/admin');
      await back.getByRole('navigation').getByRole('button', { name: zhMessages['admin.nav.orders']!, exact: true }).click();
      await expect(back.locator(`[data-admin-row="${order.id}"]:visible`)).toBeVisible();
    }
    async function adminDetail() {
      await back.locator(`[data-admin-row="${order.id}"]:visible`).getByRole('button', { name: '详情', exact: true }).click();
      const detail = back.locator(`[data-admin-order-detail="${order.id}"]`);
      await expect(detail).toBeVisible();
      return detail;
    }
    await adminOrders();
    await expect(back.locator(`[data-admin-row="${order.id}"]:visible`)).toContainText(adminTime(order.autoConfirmAt));
    await expect(back.locator(`[data-admin-row="${disputed.id}"]:visible`)).not.toContainText(adminTime(disputed.autoConfirmAt));
    await back.screenshot({ path: path.join(evidence, 'admin-01-order-list.png') });
    let detail = await adminDetail();
    await expect(detail).toContainText('自动确认到期' + adminTime(order.autoConfirmAt));
    await expect(detail).toContainText('到期前提醒未发送');
    await expect(detail).toContainText(/距到期23 小时 \d+ 分钟/);
    await back.screenshot({ path: path.join(evidence, 'admin-02-order-detail.png') });

    // 4. Inside the last hour both sides get one reminder that opens the order. The disputed order gets none.
    let deadline = await moveDeadline([order.id, disputed.id], 30 * 60_000);
    await expect.poll(async () => (await api('orders/' + order.id, buyer)).completionReminderSentAt, { timeout: 30_000 }).toBeTruthy();
    for (const locale of locales) {
      const mine = await phone(browser, buyer, locale);
      await openFromNotification(mine.tab, locale, 'COMPLETION_REMINDER', order.id, `${locale}-03-reminder-notification`);
      expect(await lineText(mine.tab)).toBe(buyerLine(locale, deadline));
      await mine.context.close();
    }
    {
      const theirs = await phone(browser, pubg, 'ar');
      await openFromNotification(theirs.tab, 'ar', 'COMPLETION_REMINDER', order.id);
      expect(await lineText(theirs.tab)).toBe(companionLine('ar', deadline));
      await theirs.context.close();
    }
    const reminded = app.state().systemNotifications.filter((n: { orderEvent: string }) => n.orderEvent === 'COMPLETION_REMINDER');
    expect(reminded.map((n: { orderId: string }) => n.orderId)).toEqual([order.id, order.id]);
    await adminOrders();
    detail = await adminDetail();
    await expect(detail).toContainText('到期前提醒已发送');
    await expect(detail).toContainText(/距到期(29|28|27) 分钟/);
    await back.screenshot({ path: path.join(evidence, 'admin-03-order-detail-reminded.png') });

    // 5. At the deadline the open pages turn to Completed without a reload.
    deadline = await moveDeadline([order.id, disputed.id], 150_000);
    const mine = await phone(browser, buyer, 'en');
    const theirs = await phone(browser, pubg, 'tr');
    await openFromNotification(mine.tab, 'en', 'COMPLETION_REMINDER', order.id);
    await openFromNotification(theirs.tab, 'tr', 'COMPLETION_REMINDER', order.id);
    expect(Date.now(), 'the pages opened before the deadline').toBeLessThan(deadline - 5_000);
    expect(await lineText(mine.tab)).toBe(buyerLine('en', deadline));
    expect(await lineText(theirs.tab)).toBe(companionLine('tr', deadline));
    let reloads = 0;
    mine.tab.on('framenavigated', frame => { if (frame === mine.tab.mainFrame()) reloads += 1; });
    await expect(currentStep(mine.tab)).toHaveText('Completed', { timeout: 180_000 });
    await expect(currentStep(theirs.tab)).toHaveText(say('tr', 'Completed'), { timeout: 20_000 });
    expect(reloads).toBe(0);
    for (const tab of [mine.tab, theirs.tab]) await expect(tab.locator('[data-auto-confirm]')).toHaveCount(0);
    const settled = await api('orders/' + order.id, buyer);
    expect(settled.status).toBe('COMPLETED');
    expect(settled.completedAt).toBeGreaterThanOrEqual(deadline);
    await shot(theirs.tab, 'tr-05-companion-auto-completed');
    await theirs.context.close();

    // The buyer can still review an order that confirmed itself.
    await mine.tab.getByRole('button', { name: 'Rate this service', exact: true }).click();
    const sheet = mine.tab.getByRole('dialog');
    await sheet.getByLabel('Your feedback').fill('Confirmed on its own, reviewed afterwards.');
    await sheet.getByRole('button', { name: 'Submit Review', exact: true }).click();
    await expect(mine.tab.getByText('Confirmed on its own, reviewed afterwards.')).toBeVisible();
    await mine.tab.getByText('Confirmed on its own, reviewed afterwards.').scrollIntoViewIfNeeded();
    await expect(mine.tab.getByRole('button', { name: 'Rate this service', exact: true })).toHaveCount(0);
    await shot(mine.tab, 'en-05-buyer-auto-completed-reviewed');
    await mine.context.close();

    // 6. The completion notification opens the order, in three languages.
    for (const locale of locales) {
      const after = await phone(browser, buyer, locale);
      await openFromNotification(after.tab, locale, 'COMPLETED', order.id, `${locale}-06-completed-notification`);
      await expect(currentStep(after.tab)).toHaveText(say(locale, 'Completed', 'مكتمل'));
      await expect(after.tab.locator('[data-auto-confirm]')).toHaveCount(0);
      await after.context.close();
    }

    // 7. The disputed order passed the same deadline and was left for support: still disputed, coins still held.
    await expect.poll(() => Date.now(), { timeout: 60_000 }).toBeGreaterThan(deadline + 12_000);
    const left = await api('orders/' + disputed.id, buyer);
    expect([left.status, left.fundingStatus, left.completionReminderSentAt]).toEqual(['DISPUTED', 'HELD', undefined]);
    {
      const { context, tab } = await phone(browser, buyer, 'ar');
      await openFromNotification(tab, 'ar', 'DISPUTED', disputed.id);
      await expect(tab.locator('[data-auto-confirm]')).toHaveCount(0);
      await shot(tab, 'ar-07-disputed-after-deadline');
      await context.close();
    }
    await adminOrders();
    await expect(back.locator(`[data-admin-row="${order.id}"]:visible`)).not.toContainText(adminTime(deadline));
    await back.screenshot({ path: path.join(evidence, 'admin-04-order-list-after.png') });
    await desk.close();
  } finally {
    await app.stop();
  }
});
