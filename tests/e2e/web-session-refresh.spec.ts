import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';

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
  expect(await refreshCookie(context)).toBeUndefined();
  expect(await storedToken(page)).toBeNull();
  // The cookie value that was live at sign-out no longer refreshes.
  const replay = await fetch(app.origin + '/api/auth/refresh', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: app.origin, Cookie: 'le3eb_rt=' + live }, body: '{}' });
  expect(replay.status).toBe(401);
});
