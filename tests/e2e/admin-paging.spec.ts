import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { messages } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * The five cursor-paged admin lists (companion review, orders, reviews, risk events, audit logs):
 * clicking the next-page button shows the second page, and the second page stays on screen.
 * Runs against a real, disposable backend with more rows than one page holds; the only change
 * to the traffic is a page size of two, so three rows are enough for a second page.
 *
 * Set ADMIN_PAGING_SCREENSHOTS=<dir> to also write a screenshot of each second page.
 */
const shotDir = process.env.ADMIN_PAGING_SCREENSHOTS ? path.resolve(process.env.ADMIN_PAGING_SCREENSHOTS) : null;
const companions = ['pubg', 'fc', 'freefire'];
let app: Awaited<ReturnType<typeof isolatedApp>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
});
test.afterAll(async () => { await app?.stop(); });

async function signIn(request: APIRequestContext, name: string): Promise<string> {
  const response = await request.post(app.origin + '/api/auth/login', { data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
  const token = (await response.json()).token as string;
  expect(token, name).toBeTruthy();
  return token;
}
async function api(request: APIRequestContext, method: 'GET' | 'POST', url: string, token: string, data?: object) {
  const response = await request.fetch(app.origin + url, { method, data, headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': randomUUID() } });
  const body = await response.json().catch(() => null);
  expect(response.status(), `${method} ${url} ${JSON.stringify(body)}`).toBeLessThan(300);
  return body;
}

test('each paged admin list reaches its second page and stays there', async ({ page, request }) => {
  test.setTimeout(240_000);
  const admin = await signIn(request, 'admin');
  const buyer = await signIn(request, 'buyer1');
  const policy = await (await request.get(app.origin + '/api/money/policy')).json();
  const recharge = await api(request, 'POST', '/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
  await api(request, 'POST', '/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'admin-paging-test', receipt: 'sandbox-ok', status: 'SUCCESS' });

  // Three finished and reviewed orders, then three disputed ones: three reviews, three risk events,
  // six orders, and one audit entry for each review the admin approves.
  for (const name of companions) {
    const player = await signIn(request, name);
    const done = await api(request, 'POST', '/api/orders', buyer, { companionId: 'local_cp_' + name, quantity: 1 });
    await api(request, 'POST', `/api/orders/${done.id}/accept`, player);
    await api(request, 'POST', `/api/orders/${done.id}/start`, player);
    await api(request, 'POST', `/api/orders/${done.id}/start`, buyer);
    await api(request, 'POST', `/api/orders/${done.id}/complete`, buyer);
    const review = await api(request, 'POST', '/api/reviews', buyer, { orderId: done.id, rating: 5, content: 'Paging test review for ' + name });
    await api(request, 'POST', `/api/admin/reviews/${review.id}/moderate`, admin, { action: 'APPROVE' });
    const disputed = await api(request, 'POST', '/api/orders', buyer, { companionId: 'local_cp_' + name, quantity: 1 });
    await api(request, 'POST', `/api/orders/${disputed.id}/accept`, player);
    await api(request, 'POST', `/api/orders/${disputed.id}/start`, buyer);
    await api(request, 'POST', `/api/orders/${disputed.id}/report-start-issue`, player, { reason: 'Could not join the session' });
  }

  const lists = [
    { nav: messages.en['admin.nav.companions'], path: 'companions', next: '下一页', allStatuses: true },
    { nav: messages.en['admin.nav.orders'], path: 'orders', next: '下一页' },
    { nav: messages.en['admin.nav.reviews'], path: 'reviews', next: '下一页' },
    { nav: messages.en['admin.nav.risks'], path: 'risk-events', next: '下一页' },
    { nav: messages.en['admin.nav.audit'], path: 'audit-logs', next: '下一批' },
  ];
  // Every list request, in order, with the row ids it returned.
  const seen: Array<{ path: string; cursor: string; ids: string[] }> = [];
  await page.route(/\/api\/admin\/(companions|orders|reviews|risk-events|audit-logs)(\?|$)/, async route => {
    const url = new URL(route.request().url());
    if (route.request().method() !== 'GET') return route.continue();
    url.searchParams.set('pageSize', '2');
    const response = await route.fetch({ url: url.toString() });
    const body = await response.json();
    seen.push({ path: url.pathname.split('/').pop()!, cursor: url.searchParams.get('cursor') ?? '', ids: (body.items ?? []).map((item: { id: string }) => item.id) });
    await route.fulfill({ response, json: body });
  });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(({ value, key, uiKey }) => {
    localStorage.setItem(key, value);
    localStorage.setItem('le3eb_locale', 'en');
    sessionStorage.setItem(uiKey, '1');
  }, { value: admin, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY });
  await page.setViewportSize({ width: 1280, height: 900 });
  page.setDefaultTimeout(15_000);
  await page.goto(app.origin + '/admin');

  const rows = () => page.locator('[data-admin-row]:visible').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-admin-row')));
  const last = (name: string) => seen.filter(entry => entry.path === name).at(-1)!;
  for (const list of lists) {
    await page.getByRole('navigation').getByRole('button', { name: list.nav, exact: true }).click();
    if (list.allStatuses) {
      await page.getByPlaceholder('状态筛选').fill('');
      await page.getByRole('button', { name: '应用筛选', exact: true }).click();
    }
    await expect.poll(async () => last(list.path)?.cursor === '' && (await rows()).join() === last(list.path).ids.join(), { message: list.path + ' first page' }).toBe(true);
    const firstPage = last(list.path).ids;
    expect(firstPage, list.path + ' first page size').toHaveLength(2);

    const mark = seen.length;
    await page.getByRole('button', { name: list.next, exact: true }).click();
    const afterClick = () => seen.slice(mark).filter(entry => entry.path === list.path);
    await expect.poll(() => afterClick().some(entry => entry.cursor), { message: list.path + ' asks for the next page' }).toBe(true);
    const secondPage = afterClick().find(entry => entry.cursor)!.ids;
    expect(secondPage.length, list.path + ' second page has rows').toBeGreaterThan(0);
    expect(secondPage.some(id => firstPage.includes(id)), list.path + ' second page repeats the first').toBe(false);
    // Nothing reloads the first page over it afterwards.
    await page.waitForTimeout(2_000);
    expect(afterClick().filter(entry => !entry.cursor), list.path + ' was reloaded from the start').toEqual([]);
    expect(await rows(), list.path + ' stays on the second page').toEqual(secondPage);
    if (shotDir) {
      mkdirSync(shotDir, { recursive: true });
      await page.screenshot({ path: path.join(shotDir, `page2-${list.path}.png`), fullPage: true });
    }
  }
});
