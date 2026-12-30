import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';

// Signing out and straight back in while the sign-out answer is still on its way. The browser
// reaches the app through a small pass-through server that can keep one answer back, so the late
// answer reaches the browser exactly as the server sent it, cookie header included.
const TTL_SEC = 6;
let app: Awaited<ReturnType<typeof isolatedApp>>;
let front: http.Server;
let origin = '';
let holdSignOut: Promise<void> | null = null;
let signOutAnswers = 0;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000, env: { JWT_ACCESS_TTL_SEC: String(TTL_SEC) } });
  const target = new URL(app.origin);
  front = http.createServer((req, res) => {
    const upstream = http.request({ host: target.hostname, port: target.port, method: req.method, path: req.url, headers: req.headers }, async answer => {
      if (req.method === 'POST' && req.url === '/api/auth/logout') {
        signOutAnswers += 1;
        if (holdSignOut) await holdSignOut;
      }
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
  await new Promise(resolve => front?.close(resolve));
  await app?.stop();
});

const storedToken = (page: Page) => page.evaluate(key => localStorage.getItem(key), BUSINESS_TOKEN_KEY);
const refreshCookie = async (context: BrowserContext) => (await context.cookies(origin + '/api/auth/refresh')).find(cookie => cookie.name === 'le3eb_rt');
const subject = (token: string) => JSON.parse(atob(token.split('.')[1])).sub as string;
const signIn = async (page: Page, open = true) => {
  if (open) await page.goto(origin);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('tab', { name: 'Password', exact: true }).click();
  await page.locator('input[type=email]').fill('buyer1@local.le3eb.invalid');
  await page.locator('input[type=password]').fill(LOCAL_SEED_PASSWORD);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Trending Realms' })).toBeVisible({ timeout: 30_000 });
};

test('signing in again right after signing out keeps renewing when the sign-out answer arrives late', async ({ page, context }) => {
  test.setTimeout(120_000);
  // Known gap, not fixed yet: this test is expected to fail until it is. Remove the next line with the fix.
  test.fail();
  await signIn(page);
  expect((await refreshCookie(context))?.httpOnly).toBe(true);
  let release!: () => void;
  holdSignOut = new Promise<void>(resolve => { release = resolve; });
  await page.getByRole('button', { name: 'Me', exact: true }).click();
  await page.getByText('Settings', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Logout Account' }).click();
  // The server has handled the sign-out; its answer is being kept back.
  await expect.poll(() => signOutAnswers, { timeout: 15_000 }).toBe(1);
  // No page load in between: a navigation would cancel the pending sign-out request.
  let delivered = false;
  page.on('response', response => { if (response.url().endsWith('/api/auth/logout')) delivered = true; });
  await signIn(page, false);
  const signedInAs = subject((await storedToken(page))!);
  expect(await refreshCookie(context)).toBeDefined();
  const refreshes: number[] = [];
  context.on('response', response => { if (response.url().endsWith('/api/auth/refresh')) refreshes.push(response.status()); });
  release();
  holdSignOut = null;
  await expect.poll(() => delivered, { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(TTL_SEC * 2500);
  // Still signed in as the same account, renewed with the new cookie, never refused.
  expect(await refreshCookie(context), 'the new sign-in still has its cookie').toBeDefined();
  expect(refreshes.filter(status => status !== 200)).toEqual([]);
  expect(refreshes.length).toBeGreaterThanOrEqual(2);
  const now = await storedToken(page);
  expect(now).not.toBeNull();
  expect(subject(now!)).toBe(signedInAs);
  await expect(page.getByRole('heading', { name: 'Trending Realms' })).toBeVisible();
});
