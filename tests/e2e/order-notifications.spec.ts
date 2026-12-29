import path from 'node:path';
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { ticketCopy } from '../../client/original/ticketCopy';
import { isolatedApp } from '../helpers/isolatedApp';

const expect = baseExpect.configure({ timeout: 15_000 });

const copy = {
  en: { messages: 'Messages', notifications: 'Notifications', order: 'Order', system: 'System', confirm: 'Confirm', back: 'Back', unavailable: 'This order is not available.' },
  ar: { messages: 'الرسائل', notifications: 'الإشعارات', order: 'الطلبات', system: 'النظام', confirm: 'تأكيد', back: 'رجوع', unavailable: 'هذا الطلب غير متاح.' },
} as const;

test('order events show in the Order tab, open the order and mark read apart from System, in English and Arabic', async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  const evidence = process.env.ORDER_NOTIFICATIONS_SCREENSHOTS
    ? path.resolve('qa-artifacts/order-notifications') : info.outputPath('order-notifications');
  try {
    async function headersFor(email: string) {
      const login = await page.request.post(app.origin + '/api/auth/login', { data: { email, password: LOCAL_SEED_PASSWORD } });
      expect(login.ok(), email).toBeTruthy();
      return { Authorization: 'Bearer ' + (await login.json()).token };
    }
    const buyer = await headersFor('buyer1@local.le3eb.invalid');
    const player = await headersFor('pubg@local.le3eb.invalid');
    const admin = await headersFor('admin@local.le3eb.invalid');
    const post = async (url: string, headers: Record<string, string>, data?: unknown) => {
      const response = await page.request.post(app.origin + url, { headers, data });
      expect(response.ok(), url).toBeTruthy();
      return response.status() === 204 ? undefined : response.json();
    };
    const inbox = async (includeOrders: boolean) => (await (await page.request.get(
      `${app.origin}/api/notifications/system${includeOrders ? '?includeOrders=true' : ''}`, { headers: buyer })).json()) as
      Array<{ id: string; kind: string; orderId?: string; orderEvent?: string; read: boolean }>;

    const policy = await (await page.request.get(app.origin + '/api/money/policy')).json();
    const recharge = await post('/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    await post('/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'order-notifications', receipt: 'sandbox-ok', status: 'SUCCESS' });

    // An unread System row that marking the Order tab must leave alone.
    const ticket = await post('/api/tickets', buyer, { subject: 'ORDER', body: 'Where is my order update?' });
    await post(`/api/admin/tickets/${ticket.id}/assign`, admin, {});
    await post(`/api/admin/tickets/${ticket.id}/reply`, admin, { body: 'We are looking at it.' });

    async function openNotifications(browser: Browser, locale: keyof typeof copy) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await context.addInitScript(({ token, storageKey, locale }) => {
        localStorage.setItem(storageKey, token);
        localStorage.setItem('le3eb_locale', locale);
      }, { token: buyer.Authorization.slice('Bearer '.length), storageKey: BUSINESS_TOKEN_KEY, locale });
      const tab = await context.newPage();
      await tab.goto(app.origin);
      await expect(tab.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
      await tab.getByRole('button', { name: copy[locale].messages, exact: true }).first().click();
      const bell = tab.getByRole('button', { name: copy[locale].notifications, exact: true });
      // The bell dot counts order rows too.
      await expect(bell.locator('span.bg-red-500')).toHaveCount(1);
      await bell.click();
      // Let the page transition finish so the tab is not clicked mid-slide (which scrolls the page).
      await expect(tab.locator('[data-view="NOTIFICATIONS"]')).toBeVisible();
      const orderTab = tab.getByRole('button', { name: copy[locale].order, exact: true });
      let lastBox = '';
      await expect.poll(async () => {
        const box = JSON.stringify(await orderTab.boundingBox());
        const still = box === lastBox;
        lastBox = box;
        return still;
      }, { intervals: [200] }).toBe(true);
      await orderTab.click();
      await expect.poll(() => tab.evaluate(() => window.scrollY)).toBe(0);
      // The underline slides on a JS animation; it must come to rest under the selected tab.
      await expect.poll(() => tab.getByRole('group', { name: copy[locale].notifications, exact: true }).evaluate(group => {
        const selected = group.querySelector('button[aria-pressed="true"]')!.getBoundingClientRect();
        const line = group.querySelector('button[aria-pressed="true"] > span.bg-brand')?.getBoundingClientRect();
        return line ? `${Math.round(line.x - selected.x) + 0},${Math.round(line.width - selected.width) + 0}` : 'none';
      })).toBe('0,0');
      return { context, tab };
    }
    async function shot(target: Page, name: string) {
      expect(await target.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await target.screenshot({ path: path.join(evidence, name + '.png'), animations: 'disabled' });
    }

    for (const locale of ['en', 'ar'] as const) {
      const text = copy[locale];
      const titles = ticketCopy[locale].orderNotificationTitles;
      // One order runs to service; another is cancelled before it is accepted.
      const { id: cancelled } = await post('/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
      await post(`/api/orders/${cancelled}/cancel`, buyer, {});
      const { id: running } = await post('/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
      await post(`/api/orders/${running}/accept`, player);
      await post(`/api/orders/${running}/start`, player);
      await post(`/api/orders/${running}/start`, buyer);
      const rows = (await inbox(true)).filter(row => row.orderId === running || row.orderId === cancelled);
      expect(rows.map(row => `${row.orderId === running ? 'run' : 'cancel'}:${row.orderEvent}`).sort()).toEqual(
        ['cancel:CANCELLED', 'cancel:CREATED', 'run:ACCEPTED', 'run:COMPANION_READY', 'run:CREATED', 'run:IN_SERVICE']);

      const { context, tab } = await openNotifications(browser, locale);
      const list = tab.getByRole('region', { name: ticketCopy[locale].orderNotificationsLabel });
      for (const event of ['CREATED', 'ACCEPTED', 'COMPANION_READY', 'IN_SERVICE', 'CANCELLED'] as const) {
        await expect(list.getByRole('button').filter({ hasText: titles[event] }).first()).toBeVisible();
      }
      const orderTab = tab.getByRole('button', { name: text.order, exact: true });
      const systemTab = tab.getByRole('button', { name: text.system, exact: true });
      await expect(systemTab.locator('span.bg-red-500')).not.toHaveCount(0);
      await shot(tab, `${locale}-01-order-tab`);

      // Tapping a row marks it read and opens that order.
      const started = list.getByRole('button').filter({ hasText: titles.IN_SERVICE }).first();
      await started.click();
      await expect(tab.getByText(running, { exact: false }).first()).toBeVisible();
      await expect(tab.getByText(text.unavailable)).toHaveCount(0);
      await shot(tab, `${locale}-02-order-detail`);
      expect((await inbox(true)).find(row => row.orderId === running && row.orderEvent === 'IN_SERVICE')?.read).toBe(true);

      await tab.getByRole('button', { name: text.back, exact: true }).first().click();
      await expect(list).toBeVisible();
      await expect(list.getByRole('button').filter({ hasText: titles.IN_SERVICE }).first().getByLabel(ticketCopy[locale].unreadLabel)).toHaveCount(0);

      // Mark all read on the Order tab leaves the System row unread.
      await tab.getByRole('button', { name: ticketCopy[locale].markAllRead, exact: true }).click();
      await tab.getByRole('dialog').getByRole('button', { name: text.confirm, exact: true }).click();
      await expect(list.getByLabel(ticketCopy[locale].unreadLabel)).toHaveCount(0);
      await expect(orderTab).toBeVisible();
      expect((await inbox(true)).filter(row => row.kind === 'ORDER_CHANGED').every(row => row.read)).toBe(true);
      expect((await inbox(false)).find(row => row.kind === 'TICKET_REPLY')?.read).toBe(false);
      await shot(tab, `${locale}-03-order-tab-read`);

      await systemTab.click();
      await expect(tab.getByRole('region', { name: ticketCopy[locale].systemNotificationsLabel })
        .getByLabel(ticketCopy[locale].unreadLabel)).toHaveCount(1);
      await shot(tab, `${locale}-04-system-tab-untouched`);
      await context.close();
      await post(`/api/orders/${running}/abort`, player);
    }
  } finally {
    await app.stop();
  }
});
