import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { ticketCopy } from '../../client/original/ticketCopy';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * My Feedback for a user who has never sent feedback, against a real, disposable backend: the
 * list is read once and the empty state shows (it used to stay on "Loading" while the list was
 * fetched again and again). A failed read shows the error with Retry, and Retry recovers.
 *
 * Set FEEDBACK_SCREENSHOTS=<dir> to also write the 390×844 phone screenshots of this run.
 */
const shotDir = process.env.FEEDBACK_SCREENSHOTS ? path.resolve(process.env.FEEDBACK_SCREENSHOTS) : null;
let app: Awaited<ReturnType<typeof isolatedApp>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
});
test.afterAll(async () => { await app?.stop(); });

const plans = [
  { locale: 'en' as const, user: 'buyer1', navMe: 'Me', menuFeedback: 'Feedback' },
  { locale: 'ar' as const, user: 'buyer2', navMe: 'أنا', menuFeedback: 'الملاحظات' },
];

async function shoot(page: Page, name: string) {
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.mouse.move(0, 0);
  await page.locator(':focus').evaluateAll(nodes => nodes.forEach(node => (node as HTMLElement).blur()));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shotDir, `${name}.png`) });
}

for (const plan of plans) {
  test(`My Feedback with no feedback shows the empty state, and a failed read shows Retry (${plan.locale})`, async ({ browser, request }) => {
    const c = ticketCopy[plan.locale];
    const login = await request.post(app.origin + '/api/auth/login', { data: { email: plan.user + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
    const token = (await login.json()).token as string;
    expect(token).toBeTruthy();

    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(({ key, value, lang }) => {
      localStorage.setItem(key, value);
      localStorage.setItem('le3eb_locale', lang);
    }, { key: BUSINESS_TOKEN_KEY, value: token, lang: plan.locale });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    let reads = 0;
    let failReads = false;
    await page.route(/\/api\/tickets$/, async route => {
      if (route.request().method() !== 'GET') return route.continue();
      reads += 1;
      return failReads ? route.fulfill({ status: 500, json: { error: 'INTERNAL' } }) : route.continue();
    });

    await page.goto(app.origin);
    await page.getByRole('button', { name: plan.navMe, exact: true }).click();
    await page.getByRole('button', { name: plan.menuFeedback, exact: true }).click();
    await page.getByRole('tab', { name: new RegExp(c.myTicketsTab) }).click();
    const list = page.getByRole('region', { name: c.myTicketsTab });

    // Empty: the empty state, and the list was read once and left alone.
    await expect(list.getByRole('heading', { name: c.emptyTicketsTitle })).toBeVisible();
    await expect(list.getByText(c.loadingTickets)).toHaveCount(0);
    const settled = reads;
    expect(settled).toBeLessThanOrEqual(4);
    await page.waitForTimeout(1500);
    expect(reads, 'the list is not fetched again while the page sits idle').toBe(settled);
    await expect(list.getByRole('heading', { name: c.emptyTicketsTitle })).toBeVisible();
    await shoot(page, `${plan.locale}-01-empty`);

    // A failed read: the error with Retry, not a spinner.
    failReads = true;
    await page.getByRole('button', { name: c.refresh }).click();
    const failure = list.getByRole('alert');
    await expect(failure).toContainText(c.loadTicketsFailed);
    await expect(list.getByText(c.loadingTickets)).toHaveCount(0);
    await shoot(page, `${plan.locale}-02-error`);

    // Retry recovers to the empty state.
    failReads = false;
    await failure.getByRole('button', { name: c.retry }).click();
    await expect(list.getByRole('heading', { name: c.emptyTicketsTitle })).toBeVisible();
    await context.close();
  });
}
