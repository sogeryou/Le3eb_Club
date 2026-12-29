import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * Purchase History against a real, disposable backend: the server filters by tab, date range and
 * search and returns the list a page at a time; the next page loads when the end of the list
 * scrolls into view. Walked in English and in Arabic, by two buyers with 24 completed orders and one accepted order each.
 *
 * Set ORDERS_SCREENSHOTS=<dir> to also write the 390×844 phone screenshots of this run.
 */
const shotDir = process.env.ORDERS_SCREENSHOTS ? path.resolve(process.env.ORDERS_SCREENSHOTS) : null;
const total = 25;
let app: Awaited<ReturnType<typeof isolatedApp>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
});
test.afterAll(async () => { await app?.stop(); });

const copy = {
  en: { me: 'Me', history: 'Purchase History', search: 'Search orders', dates: 'Filter dates', range: 'Date Range', end: 'End Date', confirm: 'Confirm', apply: 'Apply', empty: 'No orders found', all: 'All', completed: 'Completed', awaiting: 'Awaiting start' },
  ar: { me: 'أنا', history: 'سجل المشتريات', search: 'بحث الطلبات', dates: 'تصفية التاريخ', range: 'الفترة الزمنية', end: 'تاريخ النهاية', confirm: 'تأكيد', apply: 'تطبيق', empty: 'لا توجد طلبات', all: 'الكل', completed: 'مكتمل', awaiting: 'بانتظار البدء' },
} as const;

async function bearer(request: APIRequestContext, name: string) {
  const login = await request.post(app.origin + '/api/auth/login', { data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  return { Authorization: 'Bearer ' + (await login.json()).token as string };
}

async function post(request: APIRequestContext, url: string, headers: Record<string, string>, data?: unknown) {
  const response = await request.post(app.origin + url, { headers, data });
  expect(response.ok(), `${url} ${await response.text()}`).toBeTruthy();
  return response.json();
}

/** `count` orders the companion has accepted, so they are on the buyer's All tab; returns their ids, oldest first. */
async function acceptedOrders(request: APIRequestContext, buyer: Record<string, string>, player: Record<string, string>, count: number) {
  const policy = await (await request.get(app.origin + '/api/money/policy')).json();
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const { balance } = await (await request.get(app.origin + '/api/wallet/balance', { headers: buyer })).json();
    if (balance >= count * 7) break;
    const recharge = await post(request, '/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    await post(request, '/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'orders-paging-' + recharge.id, receipt: 'sandbox-ok', status: 'SUCCESS' });
  }
  const ids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const { id } = await post(request, '/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
    await post(request, `/api/orders/${id}/accept`, player);
    // Leave only the most recent order open for this buyer and companion.
    if (index < count - 1) {
      for (const actor of [player, buyer]) await post(request, `/api/orders/${id}/start`, actor);
      const proof = await request.post(app.origin + `/api/orders/${id}/submit-completion`, {
        headers: { ...player, 'Content-Type': 'image/png' },
        data: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM4sAAAAASUVORK5CYII=', 'base64'),
      });
      expect(proof.ok()).toBe(true);
      await post(request, `/api/orders/${id}/complete`, buyer, { proofId: (await proof.json()).completionProof.id });
    }
    ids.push(id);
  }
  return ids;
}

for (const [locale, buyerName] of [['en', 'buyer1'], ['ar', 'buyer2']] as const) {
  test(`Purchase History filters on the server and loads the next page on scroll (${locale})`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const text = copy[locale];
    const buyer = await bearer(request, buyerName);
    const player = await bearer(request, 'pubg');
    const ids = await acceptedOrders(request, buyer, player, total);

    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(({ key, token, lang }) => {
      localStorage.setItem(key, token);
      localStorage.setItem('le3eb_locale', lang);
    }, { key: BUSINESS_TOKEN_KEY, token: buyer.Authorization.slice('Bearer '.length), lang: locale });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const reads: URL[] = [];
    page.on('request', item => {
      const url = new URL(item.url());
      if (item.method() === 'GET' && url.pathname === '/api/orders') reads.push(url);
    });
    const shoot = async (name: string, target: Page = page, top = true) => {
      if (!shotDir) return;
      mkdirSync(shotDir, { recursive: true });
      await target.mouse.move(0, 0);
      if (top) await target.evaluate(() => window.scrollTo(0, 0));
      await target.waitForTimeout(400);
      await target.screenshot({ path: path.join(shotDir, `${locale}-${name}.png`) });
    };

    await page.goto(app.origin);
    await page.getByRole('button', { name: text.me, exact: true }).click();
    await page.getByRole('button', { name: text.history, exact: true }).click();
    const rows = page.locator('article');

    // The first page: 20 orders, newest first, asked for with the All tab and a page size.
    await expect(rows).toHaveCount(20);
    await expect(rows.first()).toContainText(text.awaiting);
    const first = reads.find(url => url.searchParams.get('limit') === '20' && !url.searchParams.has('cursor'))!;
    expect(first.searchParams.get('tab')).toBe('ALL');
    expect(first.searchParams.get('role')).toBe('buyer');
    await shoot('01-list');

    // The end of the list scrolls into view: the rest is read with the cursor the server gave.
    await page.locator('[data-orders-more]').scrollIntoViewIfNeeded();
    await expect(rows).toHaveCount(total);
    await expect(page.locator('[data-orders-more]')).toHaveCount(0);
    expect(reads.some(url => url.searchParams.has('cursor'))).toBe(true);
    await rows.last().scrollIntoViewIfNeeded();
    await shoot('02-next-page', page, false);

    // Search: the server matches the order ID.
    await page.getByRole('button', { name: text.search, exact: true }).click();
    await page.getByRole('textbox', { name: text.search }).fill(ids[total - 1]);
    await expect(rows).toHaveCount(1);
    expect(reads.some(url => url.searchParams.get('q') === ids[total - 1])).toBe(true);
    await shoot('03-filtered');
    // The Completed tab is the server's too: the selected order is not done yet.
    await page.getByRole('button', { name: text.completed, exact: true }).click();
    await expect(page.getByText(text.empty, { exact: true })).toBeVisible();
    expect(reads.some(url => url.searchParams.get('tab') === 'COMPLETED' && url.searchParams.get('q') === ids[total - 1])).toBe(true);
    await page.getByRole('button', { name: text.all, exact: true }).click();
    await page.getByRole('button', { name: text.search, exact: true }).click();
    await expect(rows).toHaveCount(20);

    // A range that ended last year: the server has nothing for it.
    const year = new Date().getFullYear();
    await page.getByRole('button', { name: text.dates, exact: true }).click();
    const sheet = page.getByRole('dialog', { name: text.range, exact: true });
    await sheet.getByRole('button', { name: text.end }).click();
    const wheel = page.getByRole('dialog', { name: text.end, exact: true });
    await wheel.getByText(String(year - 1), { exact: true }).click();
    await wheel.getByRole('button', { name: text.confirm, exact: true }).click();
    await sheet.getByRole('button', { name: text.apply, exact: true }).click();
    await expect(page.getByText(text.empty, { exact: true })).toBeVisible();
    await expect(rows).toHaveCount(0);
    expect(reads.some(url => url.searchParams.has('to') && !url.searchParams.has('q'))).toBe(true);
    await shoot('04-empty');
    await context.close();
  });
}
