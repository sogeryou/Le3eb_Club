import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * The profile chat button follows the server's canChat answer, and a second order with the same
 * companion that the server refuses opens the ongoing-order dialog. Runs against a real,
 * disposable backend.
 *
 * Set CHAT_ENTRY_SCREENSHOTS=<dir> to also write English and Arabic screenshots of this run.
 */
const shotDir = process.env.CHAT_ENTRY_SCREENSHOTS ? path.resolve(process.env.CHAT_ENTRY_SCREENSHOTS) : null;
const copy = {
  en: { community: 'Community', chat: 'Chat', play: 'Play', confirm: 'Confirm order', place: 'Place order', ongoing: 'Ongoing Order' },
  ar: { community: 'المجتمع', chat: 'محادثة', play: 'العب', confirm: 'تأكيد الطلب', place: 'إرسال الطلب', ongoing: 'طلب جارٍ' },
};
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
async function api(request: APIRequestContext, method: 'GET' | 'POST' | 'PUT', url: string, token: string, data?: object) {
  const response = await request.fetch(app.origin + url, { method, data, headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': randomUUID() } });
  const body = await response.json().catch(() => null);
  expect(response.status(), `${method} ${url} ${JSON.stringify(body)}`).toBeLessThan(300);
  return body;
}
async function createPost(token: string, content: string) {
  const form = new FormData();
  form.set('metadata', JSON.stringify({ clientId: randomUUID(), content, gameId: 'pubg' }));
  const response = await fetch(app.origin + '/api/community/posts', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form });
  expect(response.status).toBe(201);
}
const shoot = async (page: Page, name: string) => {
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shotDir, `${name}.png`) });
};
async function openApp(browser: Browser, token: string, locale: 'en' | 'ar') {
  const context = await browser.newContext({ viewport: { width: 430, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(({ value, key, uiKey, lang }) => {
    localStorage.setItem(key, value);
    localStorage.setItem('le3eb_locale', lang);
    sessionStorage.setItem(uiKey, '1');
  }, { value: token, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY, lang: locale });
  await page.goto(app.origin);
  return page;
}
const chatButton = (page: Page) => page.locator('[data-profile-chat]');

async function openAuthorProfile(page: Page, locale: 'en' | 'ar', text: string) {
  await page.getByRole('button', { name: copy[locale].community, exact: true }).click();
  await page.getByText(text, { exact: true }).first().click();
  await page.getByRole('button', { name: 'Profile: [LOCAL] Buyer 2' }).click();
  await expect(page.getByRole('heading', { name: '[LOCAL] Buyer 2' }).first()).toBeVisible();
}

test('the profile chat button is shown only when the server allows a chat', async ({ browser, request }) => {
  test.setTimeout(180_000);
  const buyer = await signIn(request, 'buyer1');
  const other = await signIn(request, 'buyer2');
  const text = 'Looking for a squad tonight ' + randomUUID().slice(0, 8);
  await createPost(other, text);

  for (const locale of ['en', 'ar'] as const) {
    const page = await openApp(browser, buyer, locale);
    // An ordinary user who is not a mutual follow: the server says no, and no chat button is drawn.
    const profile = page.waitForResponse(response => response.url().includes('/api/community/people/local_buyer_2'));
    await openAuthorProfile(page, locale, text);
    expect((await (await profile).json()).canChat).toBe(false);
    await expect(page.getByRole('button', { name: /Follow|متابعة/ }).first()).toBeVisible();
    await expect(chatButton(page)).toHaveCount(0);
    await shoot(page, `${locale}-01-user-no-chat`);

    // A companion's profile from the home page keeps its chat button.
    await page.goto(app.origin);
    const companion = page.waitForResponse(response => /\/api\/community\/people\//.test(response.url()));
    await page.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true }).first().click();
    expect((await (await companion).json()).canChat).toBe(true);
    await expect(chatButton(page)).toBeVisible();
    await expect(chatButton(page)).toHaveText(copy[locale].chat);
    await shoot(page, `${locale}-02-companion-chat`);
    await page.context().close();
  }

  // Once both follow each other the button appears and opens the conversation with that user.
  await api(request, 'PUT', '/api/relationships', buyer, { userId: 'local_buyer_2', action: 'follow' });
  await api(request, 'PUT', '/api/relationships', other, { userId: 'local_buyer_1', action: 'follow' });
  const page = await openApp(browser, buyer, 'en');
  await openAuthorProfile(page, 'en', text);
  await expect(chatButton(page)).toBeVisible();
  await shoot(page, 'en-03-mutual-chat');
  const opened = page.waitForRequest(req => req.method() === 'POST' && req.url().endsWith('/api/conversations'));
  await chatButton(page).click();
  expect((await opened).postDataJSON()).toEqual({ userId: 'local_buyer_2' });
  await expect(page.getByRole('heading', { name: '[LOCAL] Buyer 2' })).toBeVisible();
  await page.context().close();
});

test('a second order the server refuses opens the ongoing-order dialog', async ({ browser, request }) => {
  test.setTimeout(180_000);
  const buyer = await signIn(request, 'buyer1');
  const policy = await (await request.get(app.origin + '/api/money/policy')).json();
  const recharge = await api(request, 'POST', '/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
  await api(request, 'POST', '/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'ongoing-order-test', receipt: 'sandbox-ok', status: 'SUCCESS' });
  const attempt = async (locale: 'en' | 'ar') => {
    const page = await openApp(browser, buyer, locale);
    // The page's own check before ordering is answered with "no open orders", so the server's answer is what is shown.
    await page.route(/\/api\/orders\?.*role=buyer/, route =>
      route.request().method() === 'GET' && /CREATED/.test(route.request().url()) && !/cursor|limit/.test(route.request().url())
        ? route.fulfill({ json: [] }) : route.continue());
    await page.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true }).first().click();
    await page.getByRole('button', { name: copy[locale].play, exact: true }).click();
    await page.getByRole('button', { name: copy[locale].confirm, exact: true }).click();
    const created = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/api/orders'));
    await page.getByRole('dialog').getByRole('button', { name: copy[locale].place, exact: true }).click();
    return { page, response: await created };
  };
  // The first order goes through and stays open.
  const first = await attempt('en');
  expect(first.response.status()).toBe(201);
  await first.page.context().close();

  for (const locale of ['en', 'ar'] as const) {
    const { page, response } = await attempt(locale);
    expect(response.status()).toBe(409);
    expect((await response.json()).error.code).toBe('ORDER_ALREADY_IN_PROGRESS');
    await expect(page.getByRole('heading', { name: copy[locale].ongoing })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    await shoot(page, `${locale}-04-ongoing-order`);
    await page.context().close();
  }
});
