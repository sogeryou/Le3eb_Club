import path from 'node:path';
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

const expect = baseExpect.configure({ timeout: 15_000 });
const copy = {
  en: { me: 'Me', settings: 'Settings', notifications: 'Notifications', messages: 'Messages',
    switches: ['Chat Messages', 'Order Messages', 'System Messages', 'Post Messages'],
    always: 'Account security, bans, review results, refunds, withdrawals and support replies are always sent.',
    failed: 'Could not save your changes. Try again.' },
  ar: { me: 'أنا', settings: 'الإعدادات', notifications: 'الإشعارات', messages: 'الرسائل',
    switches: ['رسائل المحادثات', 'رسائل الطلبات', 'رسائل النظام', 'رسائل المنشورات'],
    always: 'إشعارات أمان الحساب والحظر ونتائج المراجعة والاسترداد والسحب وردود الدعم تُرسل دائمًا.',
    failed: 'تعذر حفظ التغييرات. حاول مجددًا.' },
  tr: { me: 'Profilim', settings: 'Ayarlar', notifications: 'Bildirimler', messages: 'Mesajlar',
    switches: ['Sohbet Bildirimleri', 'Sipariş Bildirimleri', 'Sistem Bildirimleri', 'Gönderi Bildirimleri'],
    always: 'Hesap güvenliği, yasaklama, inceleme sonuçları, iadeler, para çekme ve destek yanıtları her zaman gönderilir.',
    failed: 'Değişiklikleriniz kaydedilemedi. Tekrar deneyin.' },
} as const;
const preferencesPath = '/api/notifications/preferences';

test('notification switches save to the account, recover from a failed save and hide the dots of a switched-off category', async ({ page, browser }, info) => {
  test.setTimeout(300_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  const evidence = process.env.QA_CAPTURE ? path.resolve('qa-artifacts/notification-preferences') : info.outputPath('evidence');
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
    const saved = async () => (await page.request.get(app.origin + preferencesPath, { headers: buyer })).json();
    const save = async (changes: Record<string, boolean>) =>
      expect((await page.request.put(app.origin + preferencesPath, { headers: buyer, data: changes })).ok()).toBeTruthy();
    async function tab(headers: { Authorization: string }, locale: keyof typeof copy) {
      const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
      contexts.push(context);
      await context.addInitScript(({ token, storageKey, locale }) => {
        localStorage.setItem(storageKey, token);
        localStorage.setItem('le3eb_locale', locale);
      }, { token: headers.Authorization.slice('Bearer '.length), storageKey: BUSINESS_TOKEN_KEY, locale });
      const tabPage = await context.newPage();
      tabPage.setDefaultTimeout(15_000);
      await tabPage.goto(app.origin);
      return tabPage;
    }
    async function shot(target: Page, name: string) {
      // A phone-width page never scrolls sideways, in either direction.
      expect(await target.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await target.screenshot({ path: path.join(evidence, name + '.png'), animations: 'disabled' });
    }
    async function openSettings(target: Page, locale: keyof typeof copy) {
      await target.getByRole('button', { name: copy[locale].me, exact: true }).click();
      await target.getByRole('button', { name: copy[locale].settings, exact: true }).click();
      await target.getByRole('button', { name: copy[locale].notifications, exact: true }).click();
      await expect(target.getByRole('switch')).toHaveCount(4);
    }
    const allOn = { message: true, order: true, system: true, post: true };

    for (const locale of ['en', 'ar', 'tr'] as const) {
      const text = copy[locale];
      await save(allOn);
      const settings = await tab(buyer, locale);
      await openSettings(settings, locale);
      const switches = text.switches.map(name => settings.getByRole('switch', { name, exact: true }));
      // Everything starts on, with one line on what no switch can silence.
      for (const item of switches) await expect(item).toHaveAttribute('aria-checked', 'true');
      await expect(settings.getByText(text.always, { exact: true })).toBeVisible();
      expect(await settings.evaluate(() => document.documentElement.dir)).toBe(locale === 'ar' ? 'rtl' : 'ltr');
      await shot(settings, 'switches-on-' + locale);

      // Off, and saved to the account.
      await switches[1].click();
      await expect(switches[1]).toHaveAttribute('aria-checked', 'false');
      await expect.poll(saved).toEqual({ ...allOn, order: false });
      await switches[3].click();
      await expect.poll(saved).toEqual({ ...allOn, order: false, post: false });
      // In Arabic the knob rests on the right when on and moves left when off.
      const knob = (item: typeof switches[number]) => item.evaluate(node => {
        const track = node.firstElementChild!.getBoundingClientRect();
        const dot = node.firstElementChild!.firstElementChild!.getBoundingClientRect();
        return dot.x + dot.width / 2 < track.x + track.width / 2 ? 'left' : 'right';
      });
      await expect.poll(() => knob(switches[1])).toBe(locale === 'ar' ? 'right' : 'left');
      await expect.poll(() => knob(switches[0])).toBe(locale === 'ar' ? 'left' : 'right');
      await shot(settings, 'switches-two-off-' + locale);

      // A second device on the same account shows the same switches.
      const second = await tab(buyer, locale);
      await openSettings(second, locale);
      await expect(second.getByRole('switch', { name: text.switches[1], exact: true })).toHaveAttribute('aria-checked', 'false');
      await expect(second.getByRole('switch', { name: text.switches[3], exact: true })).toHaveAttribute('aria-checked', 'false');
      await expect(second.getByRole('switch', { name: text.switches[0], exact: true })).toHaveAttribute('aria-checked', 'true');
      await second.context().close();

      // A save that fails puts the switch back and says so.
      await settings.route('**' + preferencesPath, route => route.request().method() === 'PUT' ? route.abort() : route.continue());
      await switches[0].click();
      await expect(settings.getByText(text.failed, { exact: true })).toBeVisible();
      await expect(switches[0]).toHaveAttribute('aria-checked', 'true');
      await switches[1].click();
      await expect(switches[1]).toHaveAttribute('aria-checked', 'false');
      await shot(settings, 'save-failed-' + locale);
      expect(await saved()).toEqual({ ...allOn, order: false, post: false });
      await settings.unroute('**' + preferencesPath);
      // Back on again once saving works.
      await switches[3].click();
      await expect(switches[3]).toHaveAttribute('aria-checked', 'true');
      await expect.poll(saved).toEqual({ ...allOn, order: false });
      await settings.context().close();
    }

    /** The underline slides to the tab that was just selected; wait until it rests inside that tab. */
    async function underlineSettled(target: Page, locale: keyof typeof copy) {
      const pressed = target.getByRole('group', { name: copy[locale].notifications }).locator('button[aria-pressed="true"]');
      await expect(pressed).toHaveCount(1);
      await expect.poll(async () => {
        const button = await pressed.boundingBox();
        const line = await pressed.locator('span.bg-brand').boundingBox();
        return !!button && !!line && Math.abs(line.x - button.x) < 1 && Math.abs(line.width - button.width) < 1;
      }).toBe(true);
    }

    // Dots. Orders and messages arrive while both switches are off: the rows are there, the dots are not.
    await save({ ...allOn, order: false, message: false });
    const policy = await (await page.request.get(app.origin + '/api/money/policy')).json();
    const recharge = await post('/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    await post('/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'notification-preferences-e2e', receipt: 'sandbox-ok', status: 'SUCCESS' });
    const order = await post('/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
    await post(`/api/orders/${order.id}/accept`, player);
    const inbox = await (await page.request.get(app.origin + '/api/conversations', { headers: buyer })).json();
    const conversation = inbox.find((row: { peer: { displayName: string } }) => row.peer.displayName.includes('PUBG'));
    await post(`/api/conversations/${conversation.id}/messages`, player, { content: 'Ready when you are' });

    const quiet = await tab(buyer, 'en');
    await quiet.getByRole('button', { name: 'Messages', exact: true }).click();
    const chat = quiet.getByRole('button', { name: /\[LOCAL\] PUBG Player/ });
    await expect(chat.getByText('Ready when you are', { exact: true })).toBeVisible();
    await expect(chat.getByRole('img', { name: '1 unread', exact: true })).toHaveCount(0);
    const bell = quiet.getByRole('button', { name: 'Notifications', exact: true });
    await expect(bell.locator('span')).toHaveCount(0);
    await shot(quiet, 'messages-quiet-en');
    await bell.click();
    await quiet.getByRole('button', { name: 'Order', exact: true }).click();
    await underlineSettled(quiet, 'en');
    // Order placed and Accepted are both listed.
    await expect(quiet.locator('section ul > li')).toHaveCount(2);
    await expect(quiet.getByLabel('Unread', { exact: true })).toHaveCount(0);
    // Neither on the rows nor on the tab.
    await expect(quiet.locator('span.bg-red-500')).toHaveCount(0);
    await shot(quiet, 'notifications-order-quiet-en');
    // The underline sits under the selected tab in the other two languages as well, right to left included.
    for (const locale of ['ar', 'tr'] as const) {
      const other = await tab(buyer, locale);
      await other.getByRole('button', { name: copy[locale].messages, exact: true }).click();
      await other.getByRole('button', { name: copy[locale].notifications, exact: true }).click();
      await other.getByRole('group', { name: copy[locale].notifications }).getByRole('button').first().click();
      await underlineSettled(other, locale);
      await expect(other.locator('section ul > li')).toHaveCount(2);
      // The click can leave the short page scrolled a little, with the first row under the header.
      await other.evaluate(() => window.scrollTo(0, 0));
      await shot(other, 'notifications-order-quiet-' + locale);
      await other.context().close();
    }

    // Switched back on, the same unread rows show their dots again.
    await save(allOn);
    const loud = await tab(buyer, 'en');
    await loud.getByRole('button', { name: 'Messages', exact: true }).click();
    await expect(loud.getByRole('button', { name: /\[LOCAL\] PUBG Player/ }).getByRole('img', { name: '1 unread', exact: true })).toBeVisible();
    const loudBell = loud.getByRole('button', { name: 'Notifications', exact: true });
    await expect(loudBell.locator('span')).toHaveCount(1);
    await loudBell.click();
    await loud.getByRole('button', { name: 'Order', exact: true }).click();
    await expect(loud.locator('section ul > li')).toHaveCount(2);
    await expect(loud.getByLabel('Unread', { exact: true })).toHaveCount(2);
    await expect(loud.locator('span.bg-red-500')).toHaveCount(3);
    await shot(loud, 'notifications-order-on-en');
  } finally {
    await Promise.all(contexts.map(context => context.close().catch(() => {})));
    await app.stop();
  }
});
