import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';

// Signing out and straight back in while an answer for the earlier session is still on its way.
// The browser reaches the app through a small pass-through server that can keep an answer back,
// refuse a request or cut the connection, so a late answer reaches the browser exactly as the
// server sent it, headers included.
const TTL_SEC = 6;
const SEVERAL_LIFETIMES_MS = TTL_SEC * 2500;
let app: Awaited<ReturnType<typeof isolatedApp>>;
let front: http.Server;
let origin = '';
/** Per path: answers are kept back until the promise resolves. */
const hold = new Map<string, Promise<void>>();
/** Per path: how many answers the server has produced. */
const answered = new Map<string, number>();
/** Sign-out requests are not passed on: answered with an error, or the connection is cut. */
let signOutFails: 'no' | 'error' | 'cut' = 'no';

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000, env: { JWT_ACCESS_TTL_SEC: String(TTL_SEC) } });
  const target = new URL(app.origin);
  front = http.createServer((req, res) => {
    const path = (req.url ?? '').split('?')[0];
    if (path === '/api/auth/logout' && signOutFails === 'cut') return void req.socket.destroy();
    if (path === '/api/auth/logout' && signOutFails === 'error') {
      req.resume();
      res.writeHead(503, { 'Content-Type': 'application/json' });
      return void res.end('{"error":{"code":"UNAVAILABLE","message":"Unavailable"}}');
    }
    const upstream = http.request({ host: target.hostname, port: target.port, method: req.method, path: req.url, headers: req.headers }, async answer => {
      answered.set(path, (answered.get(path) ?? 0) + 1);
      await hold.get(path);
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    upstream.on('error', () => { res.statusCode = 502; res.end(); });
    req.pipe(upstream);
  });
  await new Promise<void>(resolve => front.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(front.address() as AddressInfo).port}`;
});
test.afterAll(async () => {
  front?.closeAllConnections();
  await new Promise(resolve => front?.close(resolve));
  await app?.stop();
});
test.beforeEach(() => { hold.clear(); answered.clear(); signOutFails = 'no'; });

const storedToken = (page: Page) => page.evaluate(key => localStorage.getItem(key), BUSINESS_TOKEN_KEY);
const refreshCookie = async (context: BrowserContext) => (await context.cookies(origin + '/api/auth/refresh')).find(cookie => cookie.name === 'le3eb_rt');
const subject = (token: string) => JSON.parse(atob(token.split('.')[1])).sub as string;
const signedOut = (page: Page) => page.getByRole('button', { name: 'Log in', exact: true });
const home = (page: Page) => page.getByRole('heading', { name: 'Trending Realms' });
/** `open: false` signs in on the page as it is: a page load would cancel requests still under way. */
const startSignIn = async (page: Page) => {
  await signedOut(page).click();
  await page.getByRole('tab', { name: 'Password', exact: true }).click();
  await page.locator('input[type=email]').fill('buyer1@local.le3eb.invalid');
  await page.locator('input[type=password]').fill(LOCAL_SEED_PASSWORD);
  await signedOut(page).click();
};
const signIn = async (page: Page, open = true) => {
  if (open) await page.goto(origin);
  await startSignIn(page);
  await expect(home(page)).toBeVisible({ timeout: 30_000 });
};
const signOut = async (page: Page) => {
  await page.getByRole('button', { name: 'Me', exact: true }).click();
  await page.getByText('Settings', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Logout Account' }).click();
};
const keepBack = (path: string) => {
  let release!: () => void;
  hold.set(path, new Promise<void>(resolve => { release = resolve; }));
  return () => { hold.delete(path); release(); };
};
const refreshWith = (value: string) => fetch(app.origin + '/api/auth/refresh', { method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: app.origin, Cookie: 'le3eb_rt=' + value }, body: '{}' });
const watch = (context: BrowserContext, path: string) => {
  const statuses: number[] = [];
  context.on('response', response => { if (new URL(response.url()).pathname === path) statuses.push(response.status()); });
  return statuses;
};
/** The page stays signed in as the same account over several token lifetimes, renewing each time. */
const staysSignedIn = async (page: Page, context: BrowserContext, refreshes: number[], lateRefusals = 0) => {
  const signedInAs = subject((await storedToken(page))!);
  const from = refreshes.length;
  await page.waitForTimeout(SEVERAL_LIFETIMES_MS);
  expect(await refreshCookie(context), 'the sign-in still has its cookie').toBeDefined();
  const since = refreshes.slice(from);
  expect(since.filter(status => status !== 200).length).toBeLessThanOrEqual(lateRefusals);
  expect(since.filter(status => status === 200).length).toBeGreaterThanOrEqual(2);
  const now = await storedToken(page);
  expect(now).not.toBeNull();
  expect(subject(now!)).toBe(signedInAs);
  await expect(home(page)).toBeVisible();
};

test('signing in again right after signing out keeps renewing when the sign-out answer arrives late', async ({ page, context }) => {
  test.setTimeout(120_000);
  await signIn(page);
  const first = (await refreshCookie(context))!;
  expect(first.httpOnly).toBe(true);
  const release = keepBack('/api/auth/logout');
  const signOuts = watch(context, '/api/auth/logout');
  await signOut(page);
  // The server has handled the sign-out; its answer is being kept back.
  await expect.poll(() => answered.get('/api/auth/logout') ?? 0, { timeout: 15_000 }).toBe(1);
  expect((await refreshWith(first.value)).status).toBe(401);
  await signIn(page, false);
  const refreshes = watch(context, '/api/auth/refresh');
  release();
  await expect.poll(() => signOuts.length, { timeout: 10_000 }).toBe(1);
  await staysSignedIn(page, context, refreshes);
});

test('the same holds when the sign-out and the new sign-in happen in different tabs', async ({ page, context }) => {
  test.setTimeout(120_000);
  await signIn(page);
  const second = await context.newPage();
  await second.goto(origin);
  await expect(home(second)).toBeVisible({ timeout: 30_000 });
  const release = keepBack('/api/auth/logout');
  const signOuts = watch(context, '/api/auth/logout');
  await signOut(page);
  await expect.poll(() => answered.get('/api/auth/logout') ?? 0, { timeout: 15_000 }).toBe(1);
  // The other tab follows the sign-out and is used to sign in again.
  await expect(signedOut(second)).toBeVisible({ timeout: 10_000 });
  await signIn(second, false);
  const refreshes = watch(context, '/api/auth/refresh');
  release();
  await expect.poll(() => signOuts.length, { timeout: 10_000 }).toBe(1);
  await staysSignedIn(second, context, refreshes);
  // The tab that signed out picks the shared session up again on its next load, as the same account.
  await page.goto(origin);
  await expect(home(page)).toBeVisible({ timeout: 30_000 });
  await staysSignedIn(page, context, refreshes);
});

test('a refused renewal of the earlier session that is answered late does not end the new sign-in', async ({ page, context }) => {
  test.setTimeout(120_000);
  await signIn(page);
  // The cookie is spent behind the page's back, so the page's next renewal will be refused.
  expect((await refreshWith((await refreshCookie(context))!.value)).status).toBe(200);
  const release = keepBack('/api/auth/refresh');
  const refreshes = watch(context, '/api/auth/refresh');
  await expect.poll(() => answered.get('/api/auth/refresh') ?? 0, { timeout: (TTL_SEC + 4) * 1000 }).toBeGreaterThanOrEqual(1);
  await signOut(page);
  await expect(signedOut(page)).toBeVisible({ timeout: 10_000 });
  // The user is already signing in again when the refusal finally arrives.
  await startSignIn(page);
  await page.waitForTimeout(1500);
  release();
  await expect.poll(() => refreshes.includes(401), { timeout: 10_000 }).toBe(true);
  await expect(home(page)).toBeVisible({ timeout: 30_000 });
  // Only the earlier session's own renewal was refused.
  await staysSignedIn(page, context, refreshes, 0);
});

test('a renewal of the earlier session that is answered late does not replace the new sign-in', async ({ page, context }) => {
  test.setTimeout(120_000);
  await signIn(page);
  // The page's own renewal is accepted by the server, but its answer is kept back.
  const release = keepBack('/api/auth/refresh');
  const refreshes = watch(context, '/api/auth/refresh');
  await expect.poll(() => answered.get('/api/auth/refresh') ?? 0, { timeout: (TTL_SEC + 4) * 1000 }).toBe(1);
  await signOut(page);
  await expect(signedOut(page)).toBeVisible({ timeout: 10_000 });
  // Sign in again on the page as it is. The request waits its turn behind the renewal.
  await startSignIn(page);
  await page.waitForTimeout(1500);
  expect(answered.get('/api/auth/login') ?? 0).toBe(1);
  release();
  await expect.poll(() => refreshes.length, { timeout: 10_000 }).toBe(1);
  await expect.poll(() => answered.get('/api/auth/login') ?? 0, { timeout: 10_000 }).toBe(2);
  await expect(home(page)).toBeVisible({ timeout: 30_000 });
  await staysSignedIn(page, context, refreshes);
});

for (const failure of ['error', 'cut'] as const) {
  test(`a sign-out request that ${failure === 'error' ? 'is answered with an error' : 'never gets through'} still signs out here, and a new sign-in works`, async ({ page, context }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const before = (await refreshCookie(context))!.value;
    signOutFails = failure;
    await signOut(page);
    await expect(signedOut(page)).toBeVisible({ timeout: 15_000 });
    expect(await storedToken(page)).toBeNull();
    // Not signed back in: not after a page load, not after the old token's lifetime has passed.
    const refreshes = watch(context, '/api/auth/refresh');
    await page.goto(origin);
    await expect(signedOut(page)).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout((TTL_SEC + 2) * 1000);
    await expect(signedOut(page)).toBeVisible();
    await expect(home(page)).toHaveCount(0);
    expect(await storedToken(page)).toBeNull();
    expect(refreshes).toEqual([]);
    signOutFails = 'no';
    await signIn(page, false);
    // Signing in again replaces whatever the failed sign-out left behind on the server.
    expect((await refreshWith(before)).status).toBe(401);
    await staysSignedIn(page, context, refreshes);
  });
}
