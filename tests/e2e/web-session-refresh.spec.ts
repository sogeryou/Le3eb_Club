import { randomUUID } from 'node:crypto';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { agencyEn } from '../../client/i18n/agencyMessages';
import { messages } from '../../client/i18n/messages';
import { supportCopy } from '../../admin/supportCopy';

// The web session outlives the access token. Runs with a 6-second access token so several
// lifetimes pass inside one test; the refresh is due at three quarters of that.
const TTL_SEC = 6;
const SEVERAL_LIFETIMES_MS = TTL_SEC * 2500;
let app: Awaited<ReturnType<typeof isolatedApp>>;

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  test.setTimeout(120_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 60_000, env: { JWT_ACCESS_TTL_SEC: String(TTL_SEC) } });
});
test.afterAll(async () => { await app?.stop(); });
test.beforeEach(() => { test.setTimeout(120_000); });

const storedToken = (page: Page) => page.evaluate(key => localStorage.getItem(key), BUSINESS_TOKEN_KEY);
const refreshCookie = async (context: BrowserContext) => (await context.cookies(app.origin + '/api/auth')).find(c => c.name === 'le3eb_rt');
/** Every answer the refresh endpoint gave to this context. */
const watchRefresh = (context: BrowserContext) => {
  const statuses: number[] = [];
  context.on('response', response => { if (response.url().endsWith('/api/auth/refresh')) statuses.push(response.status()); });
  return statuses;
};
const signIn = async (page: Page, name = 'buyer1') => {
  await page.goto(app.origin);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('tab', { name: 'Password', exact: true }).click();
  await page.locator('input[type=email]').fill(name + '@local.le3eb.invalid');
  await page.locator('input[type=password]').fill(LOCAL_SEED_PASSWORD);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Trending Realms' })).toBeVisible({ timeout: 30_000 });
};
const apiToken = async (name: string) => (await (await fetch(app.origin + '/api/auth/login', { method: 'POST',
  headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD }) })).json()).token as string;

test('stays signed in past the access token lifetime, with the refresh token out of reach of scripts', async ({ page, context }) => {
  const refreshes = watchRefresh(context);
  await signIn(page);
  const first = await storedToken(page);
  const cookie = await refreshCookie(context);
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/api/auth' });
  // Scripts see neither the cookie nor any copy of the refresh token.
  const visible = await page.evaluate(() => JSON.stringify([document.cookie, { ...localStorage }, { ...sessionStorage }]));
  expect(visible).not.toContain('le3eb_rt');
  expect(visible).not.toContain(cookie!.value);
  expect(visible).not.toContain('refreshToken');

  await page.waitForTimeout(SEVERAL_LIFETIMES_MS);
  await expect(page.getByRole('heading', { name: 'Trending Realms' })).toBeVisible();
  expect(await storedToken(page)).not.toBe(first);
  expect(refreshes.length).toBeGreaterThanOrEqual(2);
  expect(refreshes.every(status => status === 200)).toBe(true);
  expect((await refreshCookie(context))!.value).not.toBe(cookie!.value);
  // The session still works for a page that needs the API.
  await page.getByRole('button', { name: 'Me', exact: true }).click();
  await page.getByRole('button', { name: 'Wallet', exact: true }).click();
  await expect(page.locator('[data-recharge-package]').first()).toBeVisible();
  // A reload long after the first token expired restores the session too.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Trending Realms' })).toBeVisible({ timeout: 30_000 });
});

test('two tabs share one session and neither signs the other out', async ({ page, context }) => {
  const refreshes = watchRefresh(context);
  await signIn(page);
  const second = await context.newPage();
  await second.goto(app.origin);
  await expect(second.getByRole('heading', { name: 'Trending Realms' })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(SEVERAL_LIFETIMES_MS);
  for (const tab of [page, second]) {
    await expect(tab.getByRole('heading', { name: 'Trending Realms' })).toBeVisible();
    await tab.getByRole('button', { name: 'Me', exact: true }).click();
    await tab.getByRole('button', { name: 'Wallet', exact: true }).click();
    await expect(tab.locator('[data-recharge-package]').first()).toBeVisible();
  }
  expect(await storedToken(page)).toBe(await storedToken(second));
  expect(refreshes.length).toBeGreaterThanOrEqual(2);
  // The single-use refresh token was never spent twice.
  expect(refreshes.filter(status => status !== 200)).toEqual([]);
});

test('a failing refresh does not sign the user out; the session recovers when the server answers again', async ({ page, context }) => {
  await signIn(page);
  const before = await storedToken(page);
  let blocked = 0;
  await context.route('**/api/auth/refresh', route => { blocked += 1; return blocked % 2 ? route.fulfill({ status: 503, body: '{}' }) : route.abort(); });
  await page.waitForTimeout(SEVERAL_LIFETIMES_MS);
  expect(blocked).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('heading', { name: 'Trending Realms' })).toBeVisible();
  expect(await storedToken(page)).toBe(before);
  await context.unroute('**/api/auth/refresh');
  await expect.poll(() => storedToken(page), { timeout: 20_000 }).not.toBe(before);
  await page.getByRole('button', { name: 'Me', exact: true }).click();
  await page.getByRole('button', { name: 'Wallet', exact: true }).click();
  await expect(page.locator('[data-recharge-package]').first()).toBeVisible();
});

test('a request that meets 401 refreshes once and is retried', async ({ page, context }) => {
  const refreshes = watchRefresh(context);
  await signIn(page);
  // Hold the timer's refresh back so the access token really expires, then let requests through.
  let hold = true;
  await context.route('**/api/auth/refresh', route => hold ? route.abort() : route.continue());
  await page.waitForTimeout((TTL_SEC + 1) * 1000);
  hold = false;
  const rejected: string[] = [];
  page.on('response', response => { if (response.status() === 401) rejected.push(new URL(response.url()).pathname); });
  await page.getByRole('button', { name: 'Me', exact: true }).click();
  await page.getByRole('button', { name: 'Wallet', exact: true }).click();
  await expect(page.locator('[data-recharge-package]').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Wallet' })).toBeVisible();
  expect(refreshes.filter(status => status === 200).length).toBeGreaterThanOrEqual(1);
  expect(refreshes.filter(status => status === 401)).toEqual([]);
  // The expired token was really rejected first; the page recovered without showing it.
  expect(rejected.length).toBeGreaterThanOrEqual(1);
  expect(rejected).not.toContain('/api/auth/refresh');
});

test('signs out when the refresh is refused: a frozen account', async ({ page }) => {
  await signIn(page, 'buyer2');
  const admin = await apiToken('admin');
  const frozen = await fetch(app.origin + '/api/admin/operations/users/local_buyer_2/account-status', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + admin },
    body: JSON.stringify({ accountStatus: 'FROZEN', reason: 'Session refresh test' }) });
  expect(frozen.status).toBe(200);
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible({ timeout: (TTL_SEC + 10) * 1000 });
  expect(await storedToken(page)).toBeNull();
  // Later tests sign in as this account again.
  const restored = await fetch(app.origin + '/api/admin/operations/users/local_buyer_2/account-status', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + admin },
    body: JSON.stringify({ accountStatus: 'ACTIVE', reason: 'Session refresh test' }) });
  expect(restored.status).toBe(200);
});

test('the admin console stays signed in the same way, and signing out ends the cookie', async ({ page, context }) => {
  const refreshes = watchRefresh(context);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(app.origin + '/admin');
  await page.locator('input[type=email]').fill('admin@local.le3eb.invalid');
  await page.locator('input[type=password]').fill(LOCAL_SEED_PASSWORD);
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible({ timeout: 30_000 });
  const cookie = await refreshCookie(context);
  expect(cookie?.httpOnly).toBe(true);
  await page.waitForTimeout(SEVERAL_LIFETIMES_MS);
  await page.getByRole('button', { name: 'Withdrawal Review', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Withdrawals' })).toBeVisible();
  expect(refreshes.length).toBeGreaterThanOrEqual(2);
  expect(refreshes.every(status => status === 200)).toBe(true);
  const live = (await refreshCookie(context))!.value;
  await page.getByRole('button', { name: 'Logout', exact: true }).click();
  // Signing out of the console lands on the public welcome page.
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible();
  expect(await storedToken(page)).toBeNull();
  // The cookie value that was live at sign-out no longer refreshes.
  const replay = await fetch(app.origin + '/api/auth/refresh', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: app.origin, Cookie: 'le3eb_rt=' + live }, body: '{}' });
  expect(replay.status).toBe(401);
});

test('the admin guild review, ticket and report pages recover from an expired token without signing out', async ({ page, context }) => {
  const refreshes = watchRefresh(context);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(app.origin + '/admin');
  await page.locator('input[type=email]').fill('admin@local.le3eb.invalid');
  await page.locator('input[type=password]').fill(LOCAL_SEED_PASSWORD);
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible({ timeout: 30_000 });
  const rejected: string[] = [];
  const answers: { path: string; status: number }[] = [];
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    answers.push({ path, status: response.status() });
    if (response.status() === 401) rejected.push(path);
  });
  const nav = (name: string) => page.getByRole('navigation').getByRole('button', { name, exact: true });
  const pages = [
    { open: () => page.getByRole('button', { name: agencyEn['agency.admin.title'] }).first().click(), heading: agencyEn['agency.adminReview.title'], api: '/api/admin/agencies/create-applications' },
    { open: () => nav(messages.en['admin.nav.tickets']).click(), heading: supportCopy.en.tickets.title, api: '/api/admin/tickets' },
    { open: () => nav(messages.en['admin.nav.reports']).click(), heading: supportCopy.en.moderation.title, api: '/api/admin/operations/reports' },
  ];
  for (const item of pages) {
    // Hold the timer's refresh back so the access token really expires before the page is opened.
    let hold = true;
    await context.route('**/api/auth/refresh', route => hold ? route.abort() : route.continue());
    await page.waitForTimeout((TTL_SEC + 1) * 1000);
    hold = false;
    const before = answers.length;
    await item.open();
    await expect(page.getByRole('heading', { name: item.heading, exact: true })).toBeVisible();
    // The page's own list request met 401 and, sent again after the refresh, was answered with 2xx.
    const own = () => answers.slice(before).filter(answer => answer.path === item.api).map(answer => answer.status);
    await expect.poll(() => { const seen = own(); const at = seen.indexOf(401); return at >= 0 && seen.slice(at + 1).some(status => status >= 200 && status < 300); }, { timeout: 15_000 }).toBe(true);
    expect(own().filter(status => status !== 401 && (status < 200 || status >= 300))).toEqual([]);
    await expect(page.getByRole('button', { name: 'Logout', exact: true })).toBeVisible();
    await context.unroute('**/api/auth/refresh');
  }
  expect(rejected).not.toContain('/api/auth/refresh');
  expect(refreshes.filter(status => status === 401)).toEqual([]);
  expect(await storedToken(page)).not.toBeNull();
});

test('signing out while the token is being renewed elsewhere still ends the session everywhere, and keeps a later sign-in', async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(app.origin + '/admin');
  await page.locator('input[type=email]').fill('admin@local.le3eb.invalid');
  await page.locator('input[type=password]').fill(LOCAL_SEED_PASSWORD);
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible({ timeout: 30_000 });
  const second = await context.newPage();
  await second.goto(app.origin);
  await expect(second.getByRole('heading', { name: 'Trending Realms' })).toBeVisible({ timeout: 30_000 });
  // The sign-out request stays unanswered for longer than an access token lives, so a renewal
  // falls due in both tabs while it is under way.
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await context.route('**/api/auth/logout', async route => { await gate; await route.continue(); });
  await page.getByRole('button', { name: 'Logout', exact: true }).click();
  await expect(second.getByRole('button', { name: 'Log in', exact: true })).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout((TTL_SEC + 1) * 1000);
  expect(await storedToken(second)).toBeNull();
  // Someone signs in again in the other tab before the sign-out request is answered.
  await signIn(second, 'buyer1');
  const later = await storedToken(second);
  release();
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  expect(await storedToken(second)).not.toBeNull();
  const now = await storedToken(second);
  expect(JSON.parse(atob(now!.split('.')[1])).sub).toBe(JSON.parse(atob(later!.split('.')[1])).sub);
  expect(await refreshCookie(context)).toBeDefined();
  await second.getByRole('button', { name: 'Me', exact: true }).click();
  await expect(second.getByRole('heading', { name: '[LOCAL] Buyer 1' })).toBeVisible();
});

test('a profile answer that arrives after sign-out does not bring the session back', async ({ page, context }) => {
  await signIn(page);
  const second = await context.newPage();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let held = 0;
  await second.route('**/api/auth/session', async route => { held += 1; const response = await route.fetch(); await gate; await route.fulfill({ response }); });
  await second.goto(app.origin);
  await expect.poll(() => held, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  await page.evaluate(async key => {
    await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem(key) }, body: '{}' });
    localStorage.removeItem(key);
  }, BUSINESS_TOKEN_KEY);
  await second.waitForTimeout(500);
  release();
  // Checked several times right after the answer lands: the signed-in page must not show up even briefly.
  for (let check = 0; check < 6; check++) {
    await second.waitForTimeout(500);
    expect(await second.getByRole('heading', { name: 'Trending Realms' }).count()).toBe(0);
  }
  await expect(second.getByRole('button', { name: 'Log in', exact: true })).toBeVisible();
  expect(await storedToken(second)).toBeNull();
});

test('a stored value that is not a token signs the tab out once instead of reloading again and again', async ({ page }) => {
  await signIn(page);
  await page.evaluate(key => localStorage.setItem(key, 'undefined'), BUSINESS_TOKEN_KEY);
  let loads = 0;
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) loads += 1; });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(4000);
  expect(loads).toBe(1);
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible();
  expect(await storedToken(page)).toBeNull();
});

test('signing out in one tab signs the other tab out; a different account makes the other tab reload as that account', async ({ page, context }) => {
  await signIn(page);
  const second = await context.newPage();
  await second.goto(app.origin);
  await expect(second.getByRole('heading', { name: 'Trending Realms' })).toBeVisible({ timeout: 30_000 });
  // Sign out in the first tab through the app's own sign-out request and storage change.
  const liveBefore = (await refreshCookie(context))!.value;
  await page.evaluate(async key => {
    await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem(key) }, body: '{}' });
    localStorage.removeItem(key);
  }, BUSINESS_TOKEN_KEY);
  await expect(second.getByRole('button', { name: 'Log in', exact: true })).toBeVisible({ timeout: 10_000 });
  // Whatever cookie the browser still holds is dead on the server.
  for (const value of new Set([liveBefore, (await refreshCookie(context))?.value ?? liveBefore])) {
    const replay = await fetch(app.origin + '/api/auth/refresh', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: app.origin, Cookie: 'le3eb_rt=' + value }, body: '{}' });
    expect(replay.status).toBe(401);
  }

  // Both tabs as buyer 1 again, then one of them becomes buyer 2 without signing out first.
  await signIn(page);
  await second.reload();
  await expect(second.getByRole('heading', { name: 'Trending Realms' })).toBeVisible({ timeout: 30_000 });
  const sentAsOld: string[] = [];
  const oldToken = await storedToken(second);
  second.on('request', request => {
    if (request.url().includes('/api/') && request.headers().authorization === 'Bearer ' + oldToken) sentAsOld.push(request.url());
  });
  await page.evaluate(async ({ key, password }) => {
    const res = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'buyer2@local.le3eb.invalid', password }) });
    if (!res.ok) throw new Error('sign-in as the second account failed: ' + res.status);
    localStorage.setItem(key, (await res.json()).token);
  }, { key: BUSINESS_TOKEN_KEY, password: LOCAL_SEED_PASSWORD });
  await second.waitForEvent('load', { timeout: 15_000 });
  await second.getByRole('button', { name: 'Me', exact: true }).click();
  await expect(second.getByRole('heading', { name: '[LOCAL] Buyer 2' })).toBeVisible();
  // After the switch the tab sent nothing more with the previous account's token.
  const before = sentAsOld.length;
  await second.getByRole('button', { name: 'Wallet', exact: true }).click();
  await expect(second.locator('[data-recharge-package]').first()).toBeVisible();
  expect(sentAsOld.length).toBe(before);
});

test('an order, a gift, an exchange and a withdrawal that meet 401 are resent once and booked once', async ({ page, context }) => {
  const admin = await apiToken('admin');
  const adjust = await fetch(app.origin + '/api/admin/operations/users/local_buyer_1/wallet-adjust', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + admin, 'Idempotency-Key': 'fund-' + Date.now() },
    body: JSON.stringify({ coinDelta: 500, diamondDelta: 12000, reason: 'Session refresh test' }) });
  expect(adjust.status).toBe(200);
  await signIn(page);
  const gifts = await (await fetch(app.origin + '/api/gifts/catalog')).json() as { id: string; price?: number; unitPrice?: number; coins?: number }[];
  const policy = await page.evaluate(async key => (await (await fetch('/api/money/policy', { headers: { Authorization: 'Bearer ' + localStorage.getItem(key) } })).json()).policyId, BUSINESS_TOKEN_KEY);
  const gift = gifts[0];
  const run = 'e2e-' + Date.now();
  const orderId = randomUUID();
  const giftId = randomUUID();
  const writes = [
    { path: '/api/orders', key: null, body: { companionId: 'local_cp_pubg', quantity: 1, requestId: orderId } },
    { path: '/api/gifts/send', key: null, body: { requestId: giftId, companionId: 'local_cp_fc', giftId: gift.id, quantity: 1, unitPrice: gift.price ?? gift.unitPrice ?? gift.coins } },
    { path: '/api/wallet/exchange', key: run + '-exchange', body: { diamondAmount: 500, policyId: policy } },
    { path: '/api/wallet/withdraw-requests', key: run + '-withdraw', body: { diamondAmount: 3000, policyId: policy, channel: 'manual' } },
  ];
  // Let the access token expire without a refresh, so each write really meets a 401 first.
  let hold = true;
  await context.route('**/api/auth/refresh', route => hold ? route.abort() : route.continue());
  await page.waitForTimeout((TTL_SEC + 1) * 1000);
  const expired = await storedToken(page);
  hold = false;
  const sent: { path: string; token: string; key: string | undefined; body: string | null }[] = [];
  const answers: { path: string; status: number }[] = [];
  const refreshes = watchRefresh(context);
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST' && writes.some(w => w.path === path)) sent.push({ path, token: request.headers().authorization, key: request.headers()['idempotency-key'], body: request.postData() });
  });
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (response.request().method() === 'POST' && writes.some(w => w.path === path)) answers.push({ path, status: response.status() });
  });
  const send = () => page.evaluate(async ({ writes, token }) => Promise.all(writes.map(async w => {
    const res = await fetch(w.path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token,
      ...(w.key ? { 'Idempotency-Key': w.key } : {}) }, body: JSON.stringify(w.body) });
    return { path: w.path, status: res.status, text: (await res.text()).slice(0, 200) };
  })), { writes, token: expired });
  const first = await send();
  for (const result of first) expect(result.status, result.path + ' ' + result.text).toBeLessThan(300);
  expect(refreshes).toEqual([200]);
  const fresh = await storedToken(page);
  expect(fresh).not.toBe(expired);
  for (const w of writes) {
    const [a, b, ...more] = sent.filter(row => row.path === w.path);
    expect(more).toEqual([]);
    expect(a.token).toBe('Bearer ' + expired);
    // Same account, same key, same body; only the access token differs.
    expect(b).toEqual({ ...a, token: 'Bearer ' + fresh });
    expect(JSON.parse(a.body!)).toEqual(w.body);
    expect(a.key ?? null).toBe(w.key);
    expect(answers.filter(row => row.path === w.path).map(row => row.status)[0]).toBe(401);
  }
  const booked = () => {
    const state = app.state();
    return {
      orders: state.orders.filter((o: { createRequestId?: string }) => o.createRequestId === orderId).length,
      gifts: state.walletTransactions.filter((t: { gift?: { payment?: { requestId?: string } } }) => t.gift?.payment?.requestId === giftId).length,
      withdrawals: state.withdrawalRequests.filter((w: { userId: string }) => w.userId === 'local_buyer_1').length,
      coins: state.wallets.local_buyer_1.availableCoins ?? state.wallets.local_buyer_1.balance,
      frozenCoins: state.wallets.local_buyer_1.frozenCoins ?? 0,
      diamonds: state.diamondWallets.local_buyer_1.balance,
      frozenDiamonds: state.diamondWallets.local_buyer_1.frozenBalance ?? 0,
    };
  };
  const once = booked();
  expect(once).toMatchObject({ orders: 1, withdrawals: 1, diamonds: 12000 - 500 - 3000, frozenDiamonds: 3000 });
  expect(once.gifts).toBeGreaterThanOrEqual(1);
  expect(once.coins + once.frozenCoins).toBe(500 + 500 - gift.price!);
  // Sending all four again with the same keys books nothing more.
  await send();
  expect(booked()).toEqual(once);
});

test('a page load while the server is failing keeps the session and signs back in when it recovers', async ({ page, context }) => {
  await signIn(page);
  const token = await storedToken(page);
  let failures = 0;
  await context.route('**/api/auth/session', route => { failures += 1; return failures % 2 ? route.fulfill({ status: 503, body: '{}' }) : route.abort(); });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Log in', exact: true })).toBeVisible({ timeout: 20_000 });
  expect(failures).toBeGreaterThanOrEqual(3);
  // The stored session and the cookie are untouched.
  expect(await storedToken(page)).toBe(token);
  expect(await refreshCookie(context)).toBeDefined();
  await context.unroute('**/api/auth/session');
  await expect(page.getByRole('heading', { name: 'Trending Realms' })).toBeVisible({ timeout: 20_000 });
  expect(await storedToken(page)).not.toBeNull();
});
