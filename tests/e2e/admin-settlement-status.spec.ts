import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect as baseExpect, test, type Browser } from '@playwright/test';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { previousRiyadhWeekBounds } from '../../shared/companionLevelRules';
import { isolatedApp } from '../helpers/isolatedApp';
import { oneWeekBack } from '../helpers/oneWeekBack';

const expect = baseExpect.configure({ timeout: 15_000 });

test('the admin dashboard shows weekly settlement quietly when well, muted when a week waits and loudly when a week failed', async ({ page, browser }, info) => {
  test.setTimeout(420_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
  const evidence = process.env.QA_CAPTURE ? path.resolve('qa-artifacts/settlement-status') : info.outputPath('evidence');
  const contexts: Awaited<ReturnType<Browser['newContext']>>[] = [];
  try {
    const signIn = async (name: string) => {
      const response = await page.request.post(app.origin + '/api/auth/login', { data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
      expect(response.ok(), name).toBeTruthy();
      return (await response.json()).token as string;
    };
    const status = async (token: string) => page.request.get(app.origin + '/api/admin/companion-levels/status', { headers: { Authorization: 'Bearer ' + token } });
    async function dashboard(token: string) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      contexts.push(context);
      await context.addInitScript(({ value, key, uiKey }) => {
        localStorage.setItem(key, value);
        localStorage.setItem('le3eb_locale', 'en');
        sessionStorage.setItem(uiKey, '1');
      }, { value: token, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY });
      const tab = await context.newPage();
      tab.setDefaultTimeout(15_000);
      await tab.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
      await tab.goto(app.origin + '/admin');
      await expect(tab.getByRole('heading', { name: 'Key metrics' })).toBeVisible();
      return tab;
    }

    // Settlement is switched off in tests, so last week is still owed: a muted amber line, no alarm.
    let admin = await signIn('admin');
    const quiet = await dashboard(admin);
    const row = quiet.locator('[data-settlement]');
    await expect(row).toHaveAttribute('data-settlement', 'waiting');
    await expect(row).toContainText('Weekly level settlement');
    await expect(row).toContainText('No week settled yet');
    await expect(row).toContainText('Weeks waiting: 1');
    await expect(row).toContainText(/Next run: \d{4}\/\d\d\/\d\d 04:00 \(Riyadh\)/);
    await expect(quiet.getByRole('alert')).toHaveCount(0);
    await quiet.screenshot({ path: path.join(evidence, 'dashboard-settlement-waiting-en.png'), animations: 'disabled' });
    await quiet.context().close();
    // A buyer gets nothing from the status request.
    expect((await status(await signIn('buyer1'))).status()).toBe(403);

    // A week passes, and its settlement stopped on a failed save: what that leaves in the data.
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = oneWeekBack(JSON.parse(readFileSync(file, 'utf8')), Date.now()) as Record<string, any>;
      const week = previousRiyadhWeekBounds(Date.now());
      state.companionSettlementRuns = [{ id: week.weekKey, ...week, status: 'FAILED', startedAt: week.weekEndAt + 4 * 3_600_000,
        processedCount: 0, skippedCount: 0, totalCompanions: 3, lastError: 'Error: ENOSPC: no space left on device, write' }];
      // The second admin keeps an admin account but loses companion review.
      const finance = state.users.find((user: { email: string }) => user.email.startsWith('content-admin@'));
      finance.adminRoleTemplate = 'FINANCE_ADMIN';
      finance.permissions = finance.permissions.filter((permission: string) => permission !== 'COMPANION_REVIEW');
      writeFileSync(file, JSON.stringify(state));
    });
    const week = previousRiyadhWeekBounds(Date.now()).weekKey;

    // An admin without companion review: no row on the dashboard, and the request is refused.
    const finance = await signIn('content-admin');
    expect((await status(finance)).status()).toBe(403);
    const other = await dashboard(finance);
    await expect(other.locator('[data-settlement]')).toHaveCount(0);
    await other.context().close();

    // The reviewing admin sees the failed week, its reason and what is waiting.
    admin = await signIn('admin');
    expect(await (await status(admin)).json()).toMatchObject({ lastCompletedWeekKey: null, pendingWeeks: [week], failedWeeks: [{ weekKey: week, lastError: 'Error: ENOSPC: no space left on device, write' }] });
    const loud = await dashboard(admin);
    const alert = loud.getByRole('alert');
    await expect(alert).toHaveAttribute('data-settlement', 'failed');
    await expect(alert).toContainText(`Settlement failed for the week of ${week.replace(/-/g, '/')}`);
    await expect(alert).toContainText('Reason: Error: ENOSPC: no space left on device, write');
    await expect(alert).toContainText('Weeks waiting: 1');
    await loud.screenshot({ path: path.join(evidence, 'dashboard-settlement-failed-en.png'), animations: 'disabled' });

    // "Retry now" runs the real catch-up: the week settles and the row goes quiet again.
    await alert.getByRole('button', { name: 'Retry now', exact: true }).click();
    const calm = loud.locator('[data-settlement]');
    await expect(calm).toHaveAttribute('data-settlement', 'ok');
    await expect(calm).toContainText(`Last settled: week of ${week.replace(/-/g, '/')}`);
    await expect(calm).toContainText(/Next run: \d{4}\/\d\d\/\d\d 04:00 \(Riyadh\)/);
    await expect(calm).not.toContainText('waiting');
    await expect(loud.getByRole('alert')).toHaveCount(0);
    await loud.screenshot({ path: path.join(evidence, 'dashboard-settlement-ok-en.png'), animations: 'disabled' });
    const after = app.state();
    expect(after.companionSettlementRuns).toEqual([expect.objectContaining({ weekKey: week, status: 'COMPLETED' })]);
    expect(after.companionSettlementRuns[0].lastError).toBeUndefined();
    const ids = after.companionLevelSettlements.map((row: { id: string }) => row.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  } finally {
    await Promise.all(contexts.map(context => context.close().catch(() => {})));
    await app.stop();
  }
});
