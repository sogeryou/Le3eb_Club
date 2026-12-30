import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { messages } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { ADMIN_TEXTS, type AdminText } from '../../admin/text';
import { isolatedApp } from '../helpers/isolatedApp';

/** The console's older pages keep their text under its Chinese form; this gives the English one. */
const en = (text: AdminText) => ADMIN_TEXTS[text][0];

/**
 * The five paged admin lists (companion review, orders, reviews, risk events, audit logs), clicked
 * through in a browser: first page, a middle page, the last page, back again, and the first page
 * again after a filter change. Previous and Next are disabled where there is nowhere to go, a page
 * that was opened stays on screen, and a refresh after a write keeps the page.
 * Runs against a real, disposable backend; the only change to the traffic is a page size of one,
 * so three rows make three pages.
 *
 * Set ADMIN_PAGING_SCREENSHOTS=<dir> to also write screenshots of this run.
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

test('each paged admin list pages forward and back, stops at both ends, and returns to the first page after a filter change', async ({ page, request }) => {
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
    { nav: 'admin.nav.companions', path: 'companions', key: 'companions', order: en('升序') },
    { nav: 'admin.nav.orders', path: 'orders', key: 'orders', order: en('升序') },
    { nav: 'admin.nav.reviews', path: 'reviews', key: 'reviews', order: en('升序') },
    { nav: 'admin.nav.risks', path: 'risk-events', key: 'risks', order: en('升序') },
    { nav: 'admin.nav.audit', path: 'audit-logs', key: 'audit', order: en('最早优先') },
  ] as const;
  // Every list request, in order, with the page asked for.
  type Seen = { path: string; page: string; ids: string[] };
  const watch = async (target: Page) => {
    const seen: Seen[] = [];
    await target.route(/\/api\/admin\/(companions|orders|reviews|risk-events|audit-logs)(\?|$)/, async route => {
      const url = new URL(route.request().url());
      if (route.request().method() !== 'GET') return route.continue();
      url.searchParams.set('pageSize', '1');
      const response = await route.fetch({ url: url.toString() });
      const body = await response.json();
      seen.push({ path: url.pathname.split('/').pop()!, page: url.searchParams.get('page') ?? '1', ids: (body.items ?? []).map((item: { id: string }) => item.id) });
      await route.fulfill({ response, json: body });
    });
    await target.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
    return seen;
  };
  const enter = async (target: Page, locale: 'en' | 'ar') => {
    await target.addInitScript(({ value, key, uiKey, lang }) => {
      localStorage.setItem(key, value);
      localStorage.setItem('le3eb_locale', lang);
      sessionStorage.setItem(uiKey, '1');
    }, { value: admin, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY, lang: locale });
    await target.setViewportSize({ width: 1280, height: 900 });
    target.setDefaultTimeout(15_000);
    await target.goto(app.origin + '/admin');
  };
  const shoot = async (target: Page, name: string) => {
    if (!shotDir) return;
    mkdirSync(shotDir, { recursive: true });
    await target.mouse.move(0, 0);
    await target.screenshot({ path: path.join(shotDir, name + '.png'), fullPage: true });
  };
  const seen = await watch(page);
  await enter(page, 'en');

  const rows = () => page.locator('[data-admin-row]:visible').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-admin-row')));
  for (const list of lists) {
    await page.getByRole('navigation').getByRole('button', { name: messages.en[list.nav], exact: true }).click();
    if (list.key !== 'audit') {
      const filter = page.getByLabel(en('状态筛选'));
      await expect(filter.locator('option').first()).toHaveText(en('全部状态'));
      if (list.key === 'risks') await expect(page.getByLabel(en('严重度')).locator('option')).toHaveCount(4);
      if (list.key === 'orders') await expect(filter.locator('option')).toHaveCount(8);
    }
    const pager = page.locator(`[data-admin-pager="${list.key}"]`);
    const previous = pager.locator('[data-pager-previous]');
    const next = pager.locator('[data-pager-next]');
    const apply = page.getByRole('button', { name: list.key === 'audit' ? en('应用') : en('应用筛选'), exact: true });
    const onPage = async (number: number) => {
      await expect(pager, `${list.key} page ${number}`).toHaveAttribute('data-page', String(number));
      await expect.poll(async () => (await rows()).length, { message: `${list.key} page ${number} has its row` }).toBe(1);
      return (await rows())[0]!;
    };
    if (list.key === 'companions') {
      // Nothing is waiting for review: one empty page, and neither button can be clicked.
      await expect(pager).toHaveAttribute('data-page', '1');
      await expect(previous).toBeDisabled();
      await expect(next).toBeDisabled();
      await page.getByLabel(en('状态筛选')).selectOption('');
      await apply.click();
    }

    // First page: no way back.
    const first = await onPage(1);
    await expect(previous).toBeDisabled();
    await expect(next).toBeEnabled();
    if (list.key === 'orders') await shoot(page, 'en-01-orders-first-page');

    // A middle page: both ways open, and nothing puts the first page back over it.
    const mark = seen.length;
    await next.click();
    const second = await onPage(2);
    expect(second).not.toBe(first);
    await expect(previous).toBeEnabled();
    await expect(next).toBeEnabled();
    await page.waitForTimeout(1_500);
    expect(seen.slice(mark).filter(entry => entry.path === list.path).map(entry => entry.page), `${list.key} requests after Next`).toEqual(['2']);
    expect(await onPage(2)).toBe(second);
    if (list.key === 'orders') await shoot(page, 'en-02-orders-middle-page');

    if (list.key === 'risks') {
      // A write refreshes the lists; the page on screen stays.
      await page.locator(`[data-admin-row="${second}"]:visible`).getByRole('button', { name: en('标记已处理'), exact: true }).click();
      await expect.poll(() => seen.slice(mark).filter(entry => entry.path === list.path).length).toBeGreaterThan(1);
      expect(seen.slice(mark).filter(entry => entry.path === list.path).every(entry => entry.page === '2')).toBe(true);
      expect(await onPage(2)).toBe(second);
    }

    // On to the last page: Next can no longer be clicked.
    const visited = [first, second];
    const total = Number(await pager.getAttribute('data-pages'));
    expect(total, `${list.key} has at least three pages`).toBeGreaterThanOrEqual(3);
    for (let number = 3; number <= total; number++) {
      await next.click();
      visited.push(await onPage(number));
    }
    expect(new Set(visited).size, `${list.key} pages do not repeat`).toBe(visited.length);
    await expect(next).toBeDisabled();
    await expect(previous).toBeEnabled();
    await expect(pager.locator('[data-pager-position]')).toHaveText(`${total} / ${total}`);
    if (list.key === 'orders') await shoot(page, 'en-03-orders-last-page');

    // Back one page: the same row as on the way forward.
    await previous.click();
    expect(await onPage(total - 1)).toBe(visited[total - 2]);
    await expect(next).toBeEnabled();

    // A changed filter starts again from the first page.
    await page.getByRole('main').locator('select:visible').filter({ hasText: list.order }).selectOption({ label: list.order });
    await apply.click();
    const reordered = await onPage(1);
    // The seeded companions share one timestamp, so only the other lists show a different first row.
    if (list.key !== 'companions') expect(reordered, `${list.key} first page in the other order`).not.toBe(first);
    expect(seen.filter(entry => entry.path === list.path).at(-1)!.page, `${list.key} asked for the first page`).toBe('1');
    await expect(previous).toBeDisabled();
    if (list.key === 'orders') await shoot(page, 'en-04-orders-filter-first-page');
    if (list.key !== 'audit') {
      const checkOptions = async (label: string, field: string, values: string[]) => {
        const select = page.getByLabel(label, { exact: true });
        expect(await select.locator('option').evaluateAll(items => items.map(item => (item as HTMLOptionElement).value)))
          .toEqual(['', ...values]);
        for (const value of [...values, '']) {
          await select.selectOption(value);
          const response = page.waitForResponse(r => {
            const url = new URL(r.url());
            return url.pathname === '/api/admin/' + list.path && (url.searchParams.get(field) ?? '') === value;
          });
          await apply.click();
          const result = await response;
          expect(result.ok()).toBe(true);
          expect(new URL(result.url()).searchParams.get('page') ?? '1').toBe('1');
          const { items } = await result.json();
          if (value) for (const item of items) expect(item[field]).toBe(value);
          await expect(select).toHaveValue(value);
        }
      };
      const states = {
        companions: ['PENDING_REVIEW', 'APPROVED', 'REJECTED'],
        orders: ['CREATED', 'ACCEPTED', 'IN_SERVICE', 'AWAITING_COMPLETION', 'COMPLETED', 'CANCELLED', 'DISPUTED'],
        reviews: ['PENDING', 'APPROVED', 'REJECTED'],
        risks: ['OPEN', 'RESOLVED'],
      };
      await checkOptions(en('状态筛选'), 'status', states[list.key]);
      if (list.key === 'risks') await checkOptions(en('严重度'), 'severity', ['LOW', 'MEDIUM', 'HIGH']);
      await onPage(1);
    }
  }

  // Choosing another community region also starts again from the first page.
  await page.getByRole('navigation').getByRole('button', { name: messages.en['admin.nav.orders'], exact: true }).click();
  const orders = page.locator('[data-admin-pager="orders"]');
  await orders.locator('[data-pager-next]').click();
  await expect(orders).toHaveAttribute('data-page', '2');
  await page.getByRole('main').locator('label select').first().selectOption('ar');
  await expect(orders).toHaveAttribute('data-page', '1');
  await expect(orders.locator('[data-pager-previous]')).toBeDisabled();
  expect(seen.filter(entry => entry.path === 'orders').at(-1)!.page).toBe('1');

  // Arabic: the row runs right to left, so Previous is on the right, and both arrows point the other way.
  const arabic = await page.context().browser()!.newPage();
  await watch(arabic);
  await enter(arabic, 'ar');
  await expect(arabic.locator('html')).toHaveAttribute('dir', 'rtl');
  await arabic.getByRole('navigation').getByRole('button', { name: messages.ar['admin.nav.orders'], exact: true }).click();
  const pager = arabic.locator('[data-admin-pager="orders"]');
  await pager.locator('[data-pager-next]').click();
  await expect(pager).toHaveAttribute('data-page', '2');
  const [previousBox, nextBox] = [await pager.locator('[data-pager-previous]').boundingBox(), await pager.locator('[data-pager-next]').boundingBox()];
  expect(previousBox!.x, 'Previous sits to the right of Next').toBeGreaterThan(nextBox!.x);
  for (const arrow of await pager.locator('svg').all()) expect(await arrow.evaluate(node => getComputedStyle(node).scale)).toMatch(/^-1\b/);
  await shoot(arabic, 'ar-01-orders-middle-page');
  await arabic.close();
});
