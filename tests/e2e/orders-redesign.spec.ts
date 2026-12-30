import path from 'node:path';
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

// The page polls a disposable server that shares the runner with the browser;
// a list can take longer than the default five seconds to arrive.
const expect = baseExpect.configure({ timeout: 15_000 });
const orderTime = /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/;
const copy = {
  en: { messages: 'Messages', orders: 'Orders', tabs: 'Messages and orders', me: 'Me', history: 'Purchase History', playerCenter: 'Player Center',
    owners: 'Order ownership', customerOrders: 'Customer Orders', customerTab: 'Customer orders', awaiting: 'Awaiting confirmation', completed: 'Completed', back: 'Back',
    dates: 'Filter dates', range: 'Date Range', start: 'Start Date', end: 'End Date', confirm: 'Confirm', apply: 'Apply', reset: 'Reset',
    reversed: 'Start date can’t be later than end date.', decline: 'Decline', loadFailed: 'Could not load orders. Try again.' },
  ar: { messages: 'الرسائل', orders: 'الطلبات', tabs: 'الرسائل والطلبات', me: 'أنا', history: 'سجل المشتريات', playerCenter: 'مركز اللاعب',
    owners: 'جهة الطلب', customerOrders: 'طلبات العملاء', customerTab: 'طلبات العملاء', awaiting: 'بانتظار تأكيد المشتري', completed: 'مكتمل', back: 'رجوع',
    dates: 'تصفية التاريخ', range: 'الفترة الزمنية', start: 'تاريخ البداية', end: 'تاريخ النهاية', confirm: 'تأكيد', apply: 'تطبيق', reset: 'إعادة تعيين',
    reversed: 'لا يمكن أن يكون تاريخ البداية بعد تاريخ النهاية.', decline: 'رفض', loadFailed: 'تعذّر تحميل الطلبات. حاول مجدداً.' },
  tr: { messages: 'Mesajlar', orders: 'Siparişler', tabs: 'Mesajlar ve siparişler', me: 'Profilim', history: 'Satın Alma Geçmişi', playerCenter: 'Oyuncu Merkezi',
    owners: 'Sipariş sahibi', customerOrders: 'Müşteri Siparişleri', customerTab: 'Müşteri Siparişleri', awaiting: 'Onay bekleniyor', completed: 'Tamamlandı', back: 'Geri',
    dates: 'Tarihe göre filtrele', range: 'Tarih Aralığı', start: 'Başlangıç Tarihi', end: 'Bitiş Tarihi', confirm: 'Onayla', apply: 'Uygula', reset: 'Sıfırla',
    reversed: 'Başlangıç tarihi bitiş tarihinden sonra olamaz.', decline: 'Reddet', loadFailed: 'Siparişler yüklenemedi. Tekrar deneyin.' },
} as const;

// What a quantity of one reads as for a service priced per hour.
const hourCopy = { en: '1 hour', ar: 'ساعة واحدة', tr: '1 saat' } as const;

test('orders and messages follow the v4 layout in English, Arabic and Turkish', async ({ page, browser }, info) => {
  test.setTimeout(360_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  const evidence = process.env.FRONTEND_V4_CAPTURE ? path.resolve('docs/testing/frontend-v4/batch3') : info.outputPath('batch3');
  const contexts: Awaited<ReturnType<Browser['newContext']>>[] = [];
  try {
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
    await post('/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'orders-redesign', receipt: 'sandbox-ok', status: 'SUCCESS' });

    async function tab(headers: { Authorization: string }, locale: keyof typeof copy) {
      const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
      contexts.push(context);
      await context.addInitScript(({ token, storageKey, locale }) => {
        localStorage.setItem(storageKey, token);
        localStorage.setItem('le3eb_locale', locale);
      }, { token: headers.Authorization.slice('Bearer '.length), storageKey: BUSINESS_TOKEN_KEY, locale });
      const tabPage = await context.newPage();
      await tabPage.goto(app.origin);
      return tabPage;
    }
    async function shot(target: Page, name: string) {
      // A phone-width page never scrolls sideways, in either direction.
      expect(await target.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await target.screenshot({ path: path.join(evidence, name + '.png'), animations: 'disabled' });
    }

    // The sheets slide in on a JS spring, which Playwright's `animations: 'disabled'` does not stop.
    const settled = (target: Page, name: string) => expect.poll(async () => {
      const box = await target.getByRole('dialog', { name, exact: true }).boundingBox();
      return box ? Math.round(812 - box.y - box.height) : -1;
    }).toBe(0);

    // The tab underline slides over on a JS animation too. It has to come to rest exactly under the
    // selected tab, which in Arabic is the mirrored one; returns how far off it is as "dx,dwidth".
    const underline = (target: Page, name: string) => expect.poll(() => target.getByRole('group', { name, exact: true }).evaluate(group => {
      const selected = group.querySelector('button[aria-pressed="true"]')!.getBoundingClientRect();
      const lines = group.querySelectorAll('[data-tab-underline]');
      const line = lines[0]?.getBoundingClientRect();
      return lines.length === 1 && line ? `${Math.round(line.x - selected.x) + 0},${Math.round(line.width - selected.width) + 0}` : `${lines.length} underlines`;
    })).toBe('0,0');

    // One order per stage. The proof is a real screenshot so the order page has something to show.
    const proof = await page.goto(app.origin).then(() => page.screenshot({ type: 'png' }));
    async function order(stage: 'CREATED' | 'ACCEPTED' | 'IN_SERVICE' | 'AWAITING_COMPLETION' | 'COMPLETED', customer = buyer, seller = player, companionId = 'local_cp_pubg') {
      const { id } = await post('/api/orders', customer, { companionId, quantity: 1 });
      const steps: [string, Record<string, string>][] = [['accept', seller], ['start', seller], ['start', customer]];
      const count = { CREATED: 0, ACCEPTED: 1 }[stage as string] ?? 3;
      for (const [action, headers] of steps.slice(0, count)) await post(`/api/orders/${id}/${action}`, headers);
      if (stage === 'AWAITING_COMPLETION' || stage === 'COMPLETED') {
        const submitted = await page.request.post(`${app.origin}/api/orders/${id}/submit-completion`, {
          headers: { ...seller, 'Content-Type': 'image/png' }, data: proof,
        });
        expect(submitted.ok()).toBeTruthy();
        if (stage === 'COMPLETED') {
          await post(`/api/orders/${id}/complete`, customer, { proofId: (await submitted.json()).completionProof.id });
          await post('/api/reviews', customer, { orderId: id, rating: 5, content: 'Great round reviews.' });
        }
      }
      return id as string;
    }
    const completedId = await order('COMPLETED');
    const awaitingId = await order('AWAITING_COMPLETION');
    // Use distinct pairs for each open order. Keep the same mix of stages on both screens.
    const fc = await headersFor('fc@local.le3eb.invalid');
    const second = await headersFor('buyer2@local.le3eb.invalid');
    const ff = await headersFor('freefire@local.le3eb.invalid');
    for (const [index, customer] of [fc, second, ff].entries()) {
      const topUp = await post('/api/recharge/create', customer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
      await post('/api/recharge/verify', customer, { orderId: topUp.id, transactionId: 'orders-extra-' + index, receipt: 'sandbox-ok', status: 'SUCCESS' });
    }
    await order('IN_SERVICE', buyer, fc, 'local_cp_fc');
    await order('IN_SERVICE', fc);
    await order('CREATED', buyer, ff, 'local_cp_freefire');
    const pendingA = await order('CREATED', second);
    const pendingB = await order('CREATED', ff);
    // A message the buyer has not read yet, so the list row shows its time and the unread dot.
    const inbox = await (await page.request.get(app.origin + '/api/conversations', { headers: buyer })).json();
    const conversation = inbox.find((row: { peer: { displayName: string } }) => row.peer.displayName.includes('PUBG'));
    await post(`/api/conversations/${conversation.id}/messages`, player, { content: 'Ready when you are' });
    const status = async (id: string) => (await (await page.request.get(app.origin + '/api/orders', { headers: player })).json())
      .find((row: { id: string }) => row.id === id);

    for (const locale of ['en', 'ar', 'tr'] as const) {
      const text = copy[locale];
      // Buyer: Messages has two tabs; My orders leaves out orders the companion has not accepted yet.
      const buyerPage = await tab(buyer, locale);
      await buyerPage.getByRole('button', { name: text.messages, exact: true }).click();
      const tabs = buyerPage.getByRole('group', { name: text.tabs, exact: true });
      await expect(tabs.getByRole('button')).toHaveCount(2);
      // Each row: avatar, name with the time beside it, the last message, and a dot while it is unread.
      const chat = buyerPage.getByRole('button', { name: /\[LOCAL\] PUBG Player/ });
      await expect(chat.getByText('Ready when you are', { exact: true })).toHaveCSS('font-weight', '600');
      await expect(chat.locator('time')).toHaveText(/\S/);
      await expect(chat.locator('span[role="img"]')).toHaveCount(1);
      await expect(tabs.getByRole('button').first().locator('.sr-only')).toHaveCount(1);
      if (locale === 'en') await expect(chat.getByRole('img', { name: '1 unread', exact: true })).toBeVisible();
      await underline(buyerPage, text.tabs);
      await shot(buyerPage, 'messages-' + locale);
      await tabs.getByRole('button', { name: text.orders, exact: true }).click();
      await expect(tabs.getByRole('button', { name: text.orders, exact: true })).toHaveAttribute('aria-pressed', 'true');
      await underline(buyerPage, text.tabs);
      // Arabic lays the tabs out right to left, so Orders and its underline sit on the left half.
      // Judged by its centre: the Orders tab starts right at the middle of the screen, so its left
      // edge can read a fraction of a pixel short of it while the slide settles.
      const side = await tabs.locator('[data-tab-underline]').evaluate(line => {
        const box = line.getBoundingClientRect();
        return box.x + box.width / 2 < innerWidth / 2 ? 'left' : 'right';
      });
      expect(side).toBe(locale === 'ar' ? 'left' : 'right');
      await expect(buyerPage.locator('article')).toHaveCount(3);
      await expect(buyerPage.getByRole('group', { name: text.owners, exact: true })).toHaveCount(0);
      if (locale === 'en') {
        await expect(buyerPage.getByRole('group', { name: 'Order status' }).getByRole('button')).toHaveText(['All', 'Ongoing', 'Disputing', 'Completed']);
        await expect(buyerPage.getByText('Pending', { exact: true })).toHaveCount(0);
      }
      for (const time of await buyerPage.locator('article bdi[dir="ltr"]').allTextContents()) expect(time).toMatch(orderTime);
      // A row is the service and its time; how much was ordered is on the order page (Quantity, below).
      await expect(buyerPage.locator('article').filter({ hasText: hourCopy[locale] })).toHaveCount(0);
      await shot(buyerPage, 'orders-tab-' + locale);

      // Order page: who, progress, details from Order ID down to the three times, screenshot last, actions pinned.
      await buyerPage.locator('article').filter({ hasText: text.awaiting }).getByRole('button').click();
      const step = buyerPage.locator('li[aria-current="step"]');
      await expect(step).toHaveText(text.awaiting);
      await expect(buyerPage.locator('[data-id-label]')).toHaveText(/local_cp_pubg$/);
      const rows = buyerPage.locator('dl > div');
      await expect(rows).toHaveCount(8);
      await expect(rows.first().locator('dd')).toHaveText(awaitingId);
      await expect(rows.nth(2).locator('dd')).toHaveText(hourCopy[locale]);
      await expect(rows.nth(5).locator('dd')).toHaveText(orderTime);
      await expect(rows.nth(6).locator('dd')).toHaveText(orderTime);
      // The service ends when the screenshot is sent; servers that do not record that moment show a dash until completion.
      await expect(rows.nth(7).locator('dd')).toHaveText(/^(—|\d{4}\/\d{2}\/\d{2} \d{2}:\d{2})$/);
      if (locale === 'en') {
        await expect(rows.locator('dt')).toHaveText(['Order ID', 'Service', 'Quantity', 'Unit Price', 'Total', 'Order time', 'Service start', 'Service end']);
        await expect(buyerPage.getByText('Companion', { exact: true })).toHaveCount(0);
        await expect(buyerPage.getByRole('button', { name: 'Copy ID', exact: true })).toBeVisible();
        await expect(buyerPage.getByRole('button', { name: 'Chat', exact: true })).toBeVisible();
        await expect(buyerPage.getByRole('button', { name: 'Service Completed', exact: true })).toBeInViewport();
      }
      await expect(buyerPage.locator('section img').last()).toBeVisible();
      await shot(buyerPage, 'order-detail-' + locale);
      await buyerPage.locator('section img').last().scrollIntoViewIfNeeded();
      await shot(buyerPage, 'order-detail-screenshot-' + locale);

      // Purchase History uses the same list; its date range refuses a start after the end.
      await buyerPage.goto(app.origin);
      await buyerPage.getByRole('button', { name: text.me, exact: true }).click();
      await buyerPage.getByRole('button', { name: text.history, exact: true }).click();
      await expect(buyerPage.locator('article')).toHaveCount(3);
      if (locale === 'en') {
        // A service that is still running has no end time yet.
        await buyerPage.locator('article').filter({ hasText: 'Ongoing' }).getByRole('button').click();
        await expect(buyerPage.locator('dl > div').nth(6).locator('dd')).toHaveText(orderTime);
        await expect(buyerPage.locator('dl > div').nth(7).locator('dd')).toHaveText('—');
        await buyerPage.getByRole('button', { name: text.back, exact: true }).click();
      }
      await buyerPage.locator('article').filter({ hasText: text.completed }).getByRole('button').click();
      await expect(buyerPage.locator('dl > div').nth(7).locator('dd')).toHaveText(orderTime);
      await expect(buyerPage.getByText('Great round reviews.', { exact: true })).toBeVisible();
      await shot(buyerPage, 'order-completed-' + locale);
      await buyerPage.getByRole('button', { name: text.back, exact: true }).click();
      await buyerPage.getByRole('button', { name: text.dates, exact: true }).click();
      const sheet = buyerPage.getByRole('dialog', { name: text.range, exact: true });
      const year = new Date().getFullYear();
      await sheet.getByRole('button', { name: text.end }).click();
      const endPicker = buyerPage.getByRole('dialog', { name: text.end, exact: true });
      await endPicker.getByText(String(year - 1), { exact: true }).click();
      await endPicker.getByRole('button', { name: text.confirm, exact: true }).click();
      await expect(sheet.getByRole('button', { name: text.end })).toContainText(new RegExp(`^.*${year - 1}/\\d{2}/\\d{2}$`));
      await sheet.getByRole('button', { name: text.start }).click();
      const startPicker = buyerPage.getByRole('dialog', { name: text.start, exact: true });
      await expect(startPicker.getByRole('alert')).toHaveText(text.reversed);
      await expect(startPicker.getByRole('button', { name: text.confirm, exact: true })).toBeDisabled();
      await settled(buyerPage, text.start);
      // Cancel is a short word in Arabic and Turkish; it still has to be a full-size tap target.
      const cancel = (await startPicker.getByRole('button').first().boundingBox())!;
      expect(Math.min(cancel.width, cancel.height), 'Cancel tap target').toBeGreaterThanOrEqual(44);
      await shot(buyerPage, 'date-range-reversed-' + locale);
      await startPicker.getByText(String(year - 2), { exact: true }).click();
      await expect(startPicker.getByRole('alert')).toHaveText('');
      await startPicker.getByRole('button', { name: text.confirm, exact: true }).click();
      await expect(startPicker).toBeHidden();
      await settled(buyerPage, text.range);
      await shot(buyerPage, 'date-range-' + locale);
      await sheet.getByRole('button', { name: text.apply, exact: true }).click();
      await expect(buyerPage.locator('article')).toHaveCount(0);
      await buyerPage.getByRole('button', { name: text.dates, exact: true }).click();
      await sheet.getByRole('button', { name: text.reset, exact: true }).click();
      await expect(buyerPage.locator('article')).toHaveCount(3);

      // Companion: Player Center opens the same list on Customer orders, with the customer's name on every row.
      const playerPage = await tab(player, locale);
      await playerPage.getByRole('button', { name: text.me, exact: true }).click();
      await playerPage.getByRole('button', { name: text.playerCenter }).click();
      await playerPage.getByRole('button', { name: text.customerOrders, exact: true }).click();
      await expect(playerPage.getByRole('button', { name: text.customerTab, exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(playerPage.locator('article')).toHaveCount(5);
      await expect(playerPage.locator('article').filter({ hasText: '[LOCAL] Buyer 1' })).toHaveCount(2);
      await expect(playerPage.locator('article').filter({ hasText: '[LOCAL] Buyer 2' })).toHaveCount(1);
      await expect(playerPage.getByRole('button', { name: text.decline, exact: true })).toHaveCount(2);
      await shot(playerPage, 'customer-orders-' + locale);
    }

    // Decline asks first; Accept and Decline use the existing order actions.
    const playerPage = await tab(player, 'en');
    await playerPage.getByRole('button', { name: 'Messages', exact: true }).click();
    // Customer orders waiting to be accepted put a dot on the Orders tab.
    await playerPage.getByRole('group', { name: 'Messages and orders' }).getByRole('button', { name: 'Orders New activity', exact: true }).click();
    await expect(playerPage.getByRole('button', { name: 'My orders', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(playerPage.getByText('No orders found', { exact: true })).toBeVisible();
    await playerPage.getByRole('button', { name: 'Customer orders', exact: true }).click();
    const decline = playerPage.getByRole('button', { name: 'Decline', exact: true });
    const dialog = playerPage.getByRole('dialog', { name: 'Decline order', exact: true });
    await decline.first().click();
    await expect(dialog).toBeVisible();
    await shot(playerPage, 'decline-confirm-en');
    await dialog.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(dialog).toBeHidden();
    expect((await status(pendingB)).status).toBe('CREATED');
    await decline.first().click();
    await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(decline).toHaveCount(1);
    await expect(playerPage.locator('article')).toHaveCount(4);
    expect(await status(pendingB)).toMatchObject({ status: 'CANCELLED', cancellationReason: 'REJECTED' });
    await playerPage.getByRole('button', { name: 'Accept', exact: true }).click();
    await expect(decline).toHaveCount(0);
    await expect(playerPage.getByText('Awaiting start', { exact: true })).toBeVisible();
    expect((await status(pendingA)).status).toBe('ACCEPTED');
    expect((await status(completedId)).status).toBe('COMPLETED');

    // Wallet history shares the date wheel: a start after the end cannot be confirmed there either.
    const year = new Date().getFullYear();
    await playerPage.goto(app.origin);
    await playerPage.getByRole('button', { name: 'Me', exact: true }).click();
    await playerPage.getByRole('button', { name: 'Wallet', exact: true }).click();
    await playerPage.getByRole('button', { name: 'History' }).click();
    await playerPage.getByRole('button', { name: 'Date Range', exact: true }).click();
    const range = playerPage.getByRole('dialog', { name: 'Date Range', exact: true });
    await range.getByRole('button', { name: 'End Date' }).click();
    await playerPage.getByRole('dialog', { name: 'End Date', exact: true }).getByText(String(year - 1), { exact: true }).click();
    await playerPage.getByRole('dialog', { name: 'End Date', exact: true }).getByRole('button', { name: 'Confirm', exact: true }).click();
    await range.getByRole('button', { name: 'Start Date' }).click();
    const picker = playerPage.getByRole('dialog', { name: 'Start Date', exact: true });
    await expect(picker.getByRole('alert')).toHaveText(copy.en.reversed);
    await expect(picker.getByRole('button', { name: 'Confirm', exact: true })).toBeDisabled();
    await picker.getByText(String(year - 1), { exact: true }).click();
    await expect(picker.getByRole('button', { name: 'Confirm', exact: true })).toBeEnabled();

    // 01:30 on 15 December in Riyadh and Istanbul (UTC+3) is still 14 December in UTC. Today is the
    // local day: the wheel opens on the 15th, tomorrow springs back, and today can be confirmed.
    for (const [locale, timezoneId] of [['ar', 'Asia/Riyadh'], ['tr', 'Europe/Istanbul']] as const) {
      const text = copy[locale];
      const context = await browser.newContext({ viewport: { width: 375, height: 812 }, timezoneId });
      contexts.push(context);
      await context.addInitScript(({ token, storageKey, locale }) => {
        localStorage.setItem(storageKey, token);
        localStorage.setItem('le3eb_locale', locale);
      }, { token: buyer.Authorization.slice('Bearer '.length), storageKey: BUSINESS_TOKEN_KEY, locale });
      const nightPage = await context.newPage();
      await nightPage.clock.setFixedTime(new Date('2026-12-14T22:30:00Z'));
      await nightPage.goto(app.origin);
      await nightPage.getByRole('button', { name: text.me, exact: true }).click();
      await nightPage.getByRole('button', { name: text.history, exact: true }).click();
      await nightPage.getByRole('button', { name: text.dates, exact: true }).click();
      const nightSheet = nightPage.getByRole('dialog', { name: text.range, exact: true });
      await nightSheet.getByRole('button', { name: text.end }).click();
      const wheel = nightPage.getByRole('dialog', { name: text.end, exact: true });
      const picked = wheel.locator('[data-selected="true"]');
      await expect(picked.first()).toHaveText('2026');
      await expect(picked.last()).toHaveText('15');
      await wheel.getByText('16', { exact: true }).click();
      await expect(picked.last()).toHaveText('15');
      await wheel.getByRole('button', { name: text.confirm, exact: true }).click();
      await expect(nightSheet.getByRole('button', { name: text.end })).toContainText('2026/12/15');

      // A failed load says so in the reader's language, never the browser's "Failed to fetch".
      await context.route('**/api/orders?*', route => route.abort());
      await nightPage.goto(app.origin);
      await nightPage.getByRole('button', { name: text.me, exact: true }).click();
      await nightPage.getByRole('button', { name: text.history, exact: true }).click();
      await expect(nightPage.getByRole('alert').filter({ hasText: text.loadFailed })).toBeVisible();
      await expect(nightPage.getByText(/Failed to fetch|INTERNAL/)).toHaveCount(0);
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await app.stop();
  }
});
