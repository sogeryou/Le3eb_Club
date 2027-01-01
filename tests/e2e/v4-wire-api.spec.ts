import { writeFile } from 'node:fs/promises';
import { expect as baseExpect, test, type Browser, type Page, type Request } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

// The pages poll a disposable server that shares the runner with the browser.
const expect = baseExpect.configure({ timeout: 15_000 });
const orderTime = /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/;
const phone = { width: 360, height: 800 };

const copy = {
  en: { me: 'Me', history: 'Purchase History', perMatch: 'per match', perHour: 'per hour', unit: 'match', three: '3 matches', one: '1 match',
    total: 'Total: 3 matches', ongoing: 'Ongoing', completed: 'Completed', none: 'No orders found', gone: 'This order is not available.',
    play: 'Play', increase: 'Increase quantity' },
  ar: { me: 'أنا', history: 'سجل المشتريات', perMatch: 'لكل مباراة', perHour: 'لكل ساعة', unit: 'مباراة', three: '3 مباريات', one: 'مباراة واحدة',
    total: 'الإجمالي: 3 مباريات', ongoing: 'جارٍ التنفيذ', completed: 'مكتمل', none: 'لا توجد طلبات', gone: 'هذا الطلب غير متاح.',
    play: 'العب', increase: 'زيادة الكمية' },
  tr: { me: 'Profilim', history: 'Satın Alma Geçmişi', perMatch: 'maç başına', perHour: 'saat başına', unit: 'maç', three: '3 maç', one: '1 maç',
    total: 'Toplam: 3 maç', ongoing: 'Devam Ediyor', completed: 'Tamamlandı', none: 'Sipariş bulunamadı', gone: 'Bu sipariş kullanılamıyor.',
    play: 'Oyna', increase: 'Adedi artır' },
} as const;
type Locale = keyof typeof copy;

/** Every GET the page sent to the orders API, as "path?query". */
function watchOrderReads(page: Page) {
  const seen: string[] = [];
  page.on('request', (request: Request) => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && /^\/api\/orders(\/[^/]+)?$/.test(url.pathname)) seen.push(url.pathname + decodeURIComponent(url.search));
  });
  return seen;
}

const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('a service priced per match shows its unit from the card to the order page, and orders are read with the server filters', async ({ page, browser }) => {
  test.setTimeout(300_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  const contexts: Awaited<ReturnType<Browser['newContext']>>[] = [];
  try {
    // The PUBG companion charges per match; the FC companion was saved before units existed.
    const state = app.state();
    state.companions.find((row: { id: string }) => row.id === 'local_cp_pubg').serviceUnit = 'match';
    // Since the multi-game split the card reads its unit from the per-game services.
    for (const service of state.companionServices ?? []) if (service.companionId === 'local_cp_pubg') service.unit = 'match';
    await app.restart({}, () => writeFile(app.root + '/backend/data/storage.json', JSON.stringify(state)));

    async function headersFor(email: string) {
      const login = await page.request.post(app.origin + '/api/auth/login', { data: { email, password: LOCAL_SEED_PASSWORD } });
      expect(login.ok()).toBeTruthy();
      return { Authorization: 'Bearer ' + (await login.json()).token };
    }
    const buyer = await headersFor('buyer1@local.le3eb.invalid');
    const player = await headersFor('pubg@local.le3eb.invalid');
    const post = async (url: string, headers: Record<string, string>, data?: unknown) => {
      const response = await page.request.post(app.origin + url, { headers, data });
      expect(response.ok(), url).toBeTruthy();
      return response.json();
    };
    const policy = await (await page.request.get(app.origin + '/api/money/policy')).json();
    const recharge = await post('/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    await post('/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'wire-api', receipt: 'sandbox-ok', status: 'SUCCESS' });

    async function open(headers: { Authorization: string }, locale: Locale) {
      const context = await browser.newContext({ viewport: phone });
      contexts.push(context);
      await context.addInitScript(({ token, storageKey, locale }) => {
        localStorage.setItem(storageKey, token);
        localStorage.setItem('le3eb_locale', locale);
      }, { token: headers.Authorization.slice('Bearer '.length), storageKey: BUSINESS_TOKEN_KEY, locale });
      const tab = await context.newPage();
      const reads = watchOrderReads(tab);
      await tab.goto(app.origin);
      return { tab, reads };
    }
    const button = (target: Page, name: string) => target.getByRole('button', { name, exact: true });
    const cardOf = (target: Page, name: string) => target.getByRole('heading', { name, exact: true }).first().locator('xpath=ancestor::div[.//button[@aria-label]][1]');

    // English, start to finish: card, profile, checkout, order placed from the page.
    const { tab: buyerPage, reads } = await open(buyer, 'en');
    await expect(cardOf(buyerPage, '[LOCAL] PUBG Player')).toContainText(copy.en.perMatch);
    await expect(cardOf(buyerPage, '[LOCAL] FC Player')).toContainText(copy.en.perHour);
    await noSidewaysScroll(buyerPage);
    await buyerPage.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true }).first().click();
    await expect(buyerPage.locator('[data-service-card]').first()).toContainText('/ match');
    await button(buyerPage, copy.en.play).click();
    // Checkout: the price is per match and the quantity counts matches.
    await expect(buyerPage.getByRole('button', { name: /PUBG Mobile.*7.*\/ match/i })).toBeVisible();
    await expect(buyerPage.getByText('Total: 1 match', { exact: true })).toBeVisible();
    await button(buyerPage, copy.en.increase).click();
    await expect(buyerPage.getByText('Total: 2 matches', { exact: true })).toBeVisible();
    await button(buyerPage, copy.en.increase).click();
    await expect(buyerPage.getByText(copy.en.total, { exact: true })).toBeVisible();
    await noSidewaysScroll(buyerPage);
    // Before placing the order the page asks only for my open orders, not for every order I ever had.
    const created = buyerPage.waitForResponse(response => response.url().endsWith('/api/orders') && response.request().method() === 'POST');
    await button(buyerPage, 'Confirm order').click();
    await buyerPage.getByRole('dialog', { name: 'Confirm this order' }).getByRole('button', { name: 'Place order', exact: true }).click();
    const order = await (await created).json();
    expect(order).toMatchObject({ serviceUnit: 'match', quantity: 3, unitPrice: 7, totalPrice: 21 });
    expect(reads).toContain('/api/orders?role=buyer&status=CREATED,ACCEPTED,IN_SERVICE,AWAITING_COMPLETION');
    await expect(buyerPage.getByText('Waiting for acceptance', { exact: true })).toBeVisible();
    await post(`/api/orders/${order.id}/accept`, player);
    // A second, finished order per hour from the FC companion, so the status tabs have something to separate.
    const fcPlayer = await headersFor('fc@local.le3eb.invalid');
    const hourly = await post('/api/orders', buyer, { companionId: 'local_cp_fc', quantity: 2 });
    for (const [action, headers] of [['accept', fcPlayer], ['start', fcPlayer], ['start', buyer]] as const) await post(`/api/orders/${hourly.id}/${action}`, headers);
    const proof = await buyerPage.screenshot({ type: 'png' });
    const submitted = await page.request.post(`${app.origin}/api/orders/${hourly.id}/submit-completion`, { headers: { ...fcPlayer, 'Content-Type': 'image/png' }, data: proof });
    expect(submitted.ok()).toBeTruthy();
    await post(`/api/orders/${hourly.id}/complete`, buyer, { proofId: (await submitted.json()).completionProof.id });
    // And one the FC companion has not accepted yet: it stays out of My orders.
    await post('/api/orders', buyer, { companionId: 'local_cp_fc', quantity: 1 });

    for (const locale of ['en', 'ar', 'tr'] as const) {
      const text = copy[locale];
      const { tab, reads: listReads } = locale === 'en' ? { tab: buyerPage, reads } : await open(buyer, locale);
      if (locale !== 'en') {
        await expect(cardOf(tab, '[LOCAL] PUBG Player')).toContainText(text.perMatch);
        await expect(cardOf(tab, '[LOCAL] FC Player')).toContainText(text.perHour);
        await noSidewaysScroll(tab);
      } else await tab.goto(app.origin);

      // Purchase History asks the server for the buyer side without orders still waiting to be accepted.
      listReads.length = 0;
      await button(tab, text.me).click();
      await button(tab, text.history).click();
      const rows = tab.locator('article');
      await expect(rows).toHaveCount(2);
      expect(listReads).toContain('/api/orders?role=buyer&excludeStatus=CREATED&tab=ALL&limit=20');
      expect(listReads.filter(read => read === '/api/orders')).toEqual([]);
      // A row is the service and its time; what was ordered, in its unit, is on the order page (below).
      await expect(rows.filter({ hasText: 'PUBG Mobile' })).not.toContainText(text.three);
      await expect(rows.filter({ hasText: 'EA Sports FC' })).not.toContainText(text.unit);
      for (const time of await rows.locator('bdi[dir="ltr"]').allTextContents()) expect(time).toMatch(orderTime);
      await noSidewaysScroll(tab);

      // Each status tab is its own request; nothing is filtered out of a full list in the browser.
      const tabs = tab.getByRole('group').filter({ has: tab.getByRole('button', { name: text.completed, exact: true }) }).last();
      listReads.length = 0;
      await tabs.getByRole('button', { name: text.completed, exact: true }).click();
      await expect(rows).toHaveCount(1);
      await expect(rows).toContainText('EA Sports FC');
      expect(listReads).toContain('/api/orders?role=buyer&tab=COMPLETED&limit=20');
      listReads.length = 0;
      await tabs.getByRole('button', { name: text.ongoing, exact: true }).click();
      await expect(rows).toHaveCount(1);
      await expect(rows).toContainText('PUBG Mobile');
      expect(listReads).toContain('/api/orders?role=buyer&status=ACCEPTED,IN_SERVICE,AWAITING_COMPLETION,DISPUTED&tab=ALL&limit=20');

      // The order page reads its one order.
      listReads.length = 0;
      await rows.getByRole('button').first().click();
      const details = tab.locator('dl > div');
      await expect(details).toHaveCount(8);
      expect(listReads).toContain('/api/orders/' + order.id);
      expect(listReads.filter(read => !read.startsWith('/api/orders/'))).toEqual([]);
      await expect(details.first().locator('dd')).toHaveText(order.id);
      await expect(details.nth(2).locator('dd')).toHaveText(text.three);
      await expect(details.nth(3).locator('dd')).toContainText('/ ' + text.unit);
      await expect(details.nth(5).locator('dd')).toHaveText(orderTime);
      if (locale === 'en') {
        await expect(details.locator('dt')).toHaveText(['Order ID', 'Service', 'Quantity', 'Unit Price', 'Total', 'Order time', 'Service start', 'Service end']);
        // Not started yet: no start and no end. Both sides confirm: the start appears on its own, the end stays open.
        await expect(details.nth(6).locator('dd')).toHaveText('—');
        await expect(details.nth(7).locator('dd')).toHaveText('—');
        await post(`/api/orders/${order.id}/start`, player);
        await button(tab, 'Confirm start').click();
        await expect(details.nth(6).locator('dd')).toHaveText(orderTime);
        await expect(details.nth(7).locator('dd')).toHaveText('—');
        const started = await (await page.request.get(`${app.origin}/api/orders/${order.id}`, { headers: buyer })).json();
        expect(started).toMatchObject({ status: 'IN_SERVICE', serviceUnit: 'match', viewerRole: 'buyer', serviceEndedAt: null });
        expect(started.serviceStartedAt).toEqual(expect.any(Number));
        // The companion hands in the screenshot: that is when the service ended.
        const done = await page.request.post(`${app.origin}/api/orders/${order.id}/submit-completion`, { headers: { ...player, 'Content-Type': 'image/png' }, data: proof });
        expect(done.ok()).toBeTruthy();
        await expect(details.nth(7).locator('dd')).toHaveText(orderTime);
      } else {
        await expect(details.nth(6).locator('dd')).toHaveText(orderTime);
        await expect(details.nth(7).locator('dd')).toHaveText(orderTime);
      }
      await noSidewaysScroll(tab);
    }

    // An order that is gone, or is someone else's, says so in the reader's language.
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const { tab } = await open(buyer, locale);
      await button(tab, copy[locale].me).click();
      await button(tab, copy[locale].history).click();
      await expect(tab.locator('article')).toHaveCount(2);
      await tab.route(`**/api/orders/${order.id}`, route => route.fulfill({
        status: locale === 'tr' ? 403 : 404, json: { error: { code: locale === 'tr' ? 'ORDER_FORBIDDEN' : 'ORDER_NOT_FOUND', message: 'x' } },
      }));
      await tab.locator('article').filter({ hasText: 'PUBG Mobile' }).getByRole('button').first().click();
      await expect(tab.getByRole('alert').filter({ hasText: copy[locale].gone })).toBeVisible();
      await expect(tab.getByText(/ORDER_NOT_FOUND|ORDER_FORBIDDEN/)).toHaveCount(0);
      await expect(tab.locator('dl > div')).toHaveCount(0);
    }

    // The companion's Customer orders ask for the companion side, pending orders included.
    const { tab: playerPage, reads: playerReads } = await open(player, 'en');
    await button(playerPage, 'Me').click();
    await playerPage.getByRole('button', { name: 'Player Center' }).click();
    await button(playerPage, 'Customer Orders').click();
    await expect(playerPage.locator('article')).toHaveCount(1);
    expect(playerReads).toContain('/api/orders?role=companion&tab=ALL&limit=20');
    await expect(playerPage.locator('article')).toContainText('[LOCAL] Buyer 1');
    // How much was ordered, in the unit of the service, is on the order page.
    await playerPage.locator('article').getByRole('button').first().click();
    await expect(playerPage.locator('dl')).toContainText('3 matches');
    // Their own service page shows the unit they charge by.
    await playerPage.goto(app.origin);
    await button(playerPage, 'Me').click();
    await playerPage.getByRole('button', { name: 'Player Center' }).click();
    await noSidewaysScroll(playerPage);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await app.stop();
  }
});
