import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { messages } from '../../client/i18n/messages';
import { AGENCY_ERROR_CODES, PLAYER_APPLICATION_ERROR_CODES } from '../../shared/agency';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import {
  AGENCY_NOW, coverPath, creationApplication, desertFalcons, emptyEntry, invitation, joinRequest, leaveRequest, memberEntry, memberList, mockAgency, nightOwls,
  nightOwlsTwin, ownerEntry, ownerMemberList, ownerQueues, people, playerApplicationDetail, profileChange, searchResult, type AgencyMockState,
} from '../helpers/agencyMock';
import { accountDeletionCopy } from '../../client/components/accountDeletionCopy';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * Agency Center pages, state by state. Every agency route is answered by tests/helpers/agencyMock.ts
 * through page.route, so each state (cooldown, refused, 72-hour hand-over, lost access …) can be put
 * on screen at will; the rest of the app is the real disposable server. The stand-in checks each
 * request and each of its own answers against the shared contract (shared/agency.ts); after every
 * test nothing may have fallen outside it. The same pages against the real agency backend are
 * walked in agency-real-backend.spec.ts.
 *
 * The layout checks run at 360×800, the narrowest phone supported. Set AGENCY_SCREENSHOTS=<dir> to
 * run at 390×844 instead and write the screenshots (English: every page; Arabic and Turkish: the key pages).
 */
type Locale = 'en' | 'ar' | 'tr';
type Copy = (typeof messages)[Locale];
const shotDir = process.env.AGENCY_SCREENSHOTS ? path.resolve(process.env.AGENCY_SCREENSHOTS) : null;
const VIEWPORT = shotDir ? { width: 390, height: 844 } : { width: 360, height: 800 };
const meTab = { en: 'Me', ar: 'أنا', tr: 'Profilim' };
const DAY = 86_400_000;
const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

let app: Awaited<ReturnType<typeof isolatedApp>>;
let token = '';

test.beforeAll(async ({ request }) => {
  test.setTimeout(180_000);
  // Existing self-service installations retain their application workflow during migration.
  app = await isolatedApp({ env: { AGENCY_CREATION_POLICY: 'self-service' }, client: true, startupTimeoutMs: 120_000 });
  token = (await (await request.post(app.origin + '/api/auth/login', {
    data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
  })).json()).token as string;
  expect(token).toBeTruthy();
});
test.afterAll(async () => { await app?.stop(); });

const opened: Awaited<ReturnType<typeof mockAgency>>[] = [];
test.afterEach(() => {
  for (const mock of opened.splice(0)) expect(mock.problems, 'requests and answers outside the shared contract').toEqual([]);
});

async function openApp(browser: Browser, locale: Locale, initial?: Partial<AgencyMockState> | null) {
  const context = await browser.newContext({ viewport: VIEWPORT, timezoneId: 'Asia/Riyadh', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.clock.setFixedTime(AGENCY_NOW);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  // null: no stand-in at all, so agency requests reach the real server, which has no such routes.
  const mock = initial === null ? null : await mockAgency(page, initial);
  if (mock) opened.push(mock);
  await page.addInitScript(({ value, key, loc }) => {
    localStorage.setItem(key, value);
    localStorage.setItem('le3eb_locale', loc);
  }, { value: token, key: BUSINESS_TOKEN_KEY, loc: locale });
  const m = messages[locale];
  const enter = async () => {
    await page.goto(app.origin);
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    await page.getByRole('button', { name: meTab[locale], exact: true }).first().click();
    await page.getByRole('button', { name: m['agency.center'], exact: true }).click();
    await expect(page.locator('[data-agency-page]')).toBeVisible();
  };
  return { page, context, mock: mock!, m, enter };
}

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
const back = (page: Page, locale: Locale = 'en') => page.getByRole('button', { name: locale === 'ar' ? 'رجوع' : locale === 'tr' ? 'Geri' : 'Back', exact: true }).first().click();

/** No sideways scrolling, nothing wider than the screen, and every control at least 44×44. */
async function audit(page: Page, label: string) {
  // The page slides in; measure once it rests at the screen edge.
  await expect.poll(() => page.locator('[data-agency-page]').evaluate(element => Math.round(element.getBoundingClientRect().left)), { message: label }).toBe(0);
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth) found.push(`page scrolls sideways by ${doc.scrollWidth - doc.clientWidth}px`);
    const roots = [...document.querySelectorAll<HTMLElement>('[data-agency-page], dialog[open]')];
    const controls = 'button, a[href], input:not([type=file]):not([type=radio]), textarea, label:has(input[type=radio]), label:has(input[type=file])';
    for (const root of roots) {
      for (const element of root.querySelectorAll<HTMLElement>(controls)) {
        const box = element.getBoundingClientRect();
        if (box.width === 0 || box.height === 0 || getComputedStyle(element).visibility === 'hidden') continue;
        const name = (element.getAttribute('aria-label') || element.textContent || element.tagName).trim().slice(0, 32);
        if (box.width < 43.5 || box.height < 43.5) found.push(`"${name}" is ${Math.round(box.width)}×${Math.round(box.height)}`);
        if (box.left < -0.5 || box.right > window.innerWidth + 0.5) found.push(`"${name}" leaves the screen (${Math.round(box.left)}–${Math.round(box.right)})`);
      }
    }
    return found;
  });
  expect(problems, label).toEqual([]);
}

// What a server without the agency routes answers. Production: Express has no such route, so a GET
// falls through to the page shell (200 HTML) and a write gets 404. The dev server instead hands
// unknown /api paths to Vite's proxy (whatever listens on port 3000), so it is not used here.
const missingBackend = {
  '404 JSON': { status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }) },
  'the page shell instead of data': { status: 200, contentType: 'text/html', body: '<!doctype html><html><body><div id="root"></div></body></html>' },
};
for (const [label, answer] of Object.entries(missingBackend)) {
  test(`a missing backend (${label}) shows "could not load" with a retry, never a blank page or made-up data`, async ({ browser }) => {
    const { page, m, enter } = await openApp(browser, 'en', null);
    let requests = 0;
    await page.route('**/api/agencies/**', route => { requests += 1; return route.fulfill(answer); });
    await enter();
    const alert = page.locator('[data-agency-page]').getByRole('alert');
    await expect(alert).toContainText(m['agency.loadFailed']);
    await expect(heading(page, m['agency.center'])).toBeVisible();
    await expect(button(page, m['agency.create'])).toHaveCount(0);
    await expect(page.locator('[data-agency-application], [data-agency-invitations], [data-agency-members]')).toHaveCount(0);
    await audit(page, 'load failed');
    // Retry asks again and stays on the same message while the routes are still missing.
    const before = requests;
    await button(alert, m['agency.retry']).click();
    await expect.poll(() => requests).toBeGreaterThan(before);
    await expect(alert).toContainText(m['agency.loadFailed']);
    // The routes appear (here: the stand-in is switched on) and Retry reads them.
    await page.unroute('**/api/agencies/**');
    await mockAgency(page);
    await button(alert, m['agency.retry']).click();
    await expect(button(page, m['agency.create'])).toBeEnabled();
    await expect(alert).toHaveCount(0);
    await page.context().close();
  });
}

test('non-member: can apply → create an agency, 422 marks the field, one submit, then withdraw', async ({ browser }) => {
  const { page, mock, m, enter } = await openApp(browser, 'en');
  await enter();
  await expect(button(page, m['agency.create'])).toBeEnabled();
  await expect(button(page, m['agency.join'])).toBeEnabled();
  await expect(page.getByText(m['agency.myApplications.empty'])).toBeVisible();
  await expect(page.locator('[data-agency-invitations]')).toHaveCount(0);

  await button(page, m['agency.create']).click();
  const name = page.getByLabel(m['agency.form.name'], { exact: true });
  const submit = button(page, m['agency.create.submit']);
  // Client check: the name is 2 to 30 characters once surrounding spaces are gone. Nothing is sent.
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(m['agency.error.fieldName']);
  await expect(name).toBeFocused();
  await name.fill('  R  ');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(m['agency.error.fieldName']);
  await expect(name).toHaveAttribute('maxlength', '30');
  expect(mock.writes()).toHaveLength(0);

  // Server 422 on the name: the field is marked and the typed values stay.
  mock.fail('POST', /\/api\/agencies\/applications$/, 422, { error: { code: AGENCY_ERROR_CODES.VALIDATION_FAILED, message: 'x', details: { field: 'name' } } });
  await name.fill('Official Support');
  await page.getByLabel(m['agency.form.intro'], { exact: true }).fill('A new home for Riyadh players.');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(m['agency.error.fieldName']);
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toHaveValue('Official Support');
  await expect(page.getByLabel(m['agency.form.intro'], { exact: true })).toHaveValue('A new home for Riyadh players.');

  // Cover: the existing signed-upload steps, with the agency_cover purpose.
  await page.getByLabel(m['agency.form.cover'], { exact: true }).setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: tinyPng });
  await expect(page.getByText(m['agency.form.coverChange'])).toBeVisible();
  expect(mock.calls.find(call => call.path === '/api/uploads/signed')?.body).toEqual({ purpose: 'agency_cover', mime: 'image/png' });

  // Surrounding spaces are not part of the name.
  await name.fill('  Riyadh Legends ');
  await submit.dblclick();
  await expect(toast(page, m['agency.create.submitted'])).toBeVisible();
  const created = mock.calls.filter(call => call.method === 'POST' && call.path === '/api/agencies/applications');
  expect(created.map(call => call.body)).toEqual([
    { name: 'Official Support', intro: 'A new home for Riyadh players.' },
    { name: 'Riyadh Legends', intro: 'A new home for Riyadh players.', coverKey: 'agency/cover_1.png' },
  ]);
  expect(created[1].idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  expect(created[1].idempotencyKey).not.toBe(created[0].idempotencyKey);

  // Back on the home: creation under review. Create is closed; the application can be viewed or withdrawn.
  await expect(heading(page, m['agency.center'])).toBeVisible();
  await expect(button(page, m['agency.create'])).toBeDisabled();
  const latest = page.locator('[data-agency-application="CREATE_AGENCY"]');
  await expect(latest.locator('[data-agency-status]')).toHaveText(m['agency.status.pending']);
  await expect(latest).toContainText('Riyadh Legends');
  await expect(page.getByText(m['agency.blocked.creationPending'])).toBeVisible();

  await button(latest, m['agency.viewDetails']).click();
  await expect(page.locator('[data-agency-status]')).toHaveText(m['agency.status.pending']);
  await expect(page.getByLabel(m['agency.form.name'], { exact: true })).toHaveCount(0);
  await button(page, m['agency.withdraw']).click();
  const confirm = page.getByRole('dialog', { name: m['agency.withdraw.confirm'] });
  await button(confirm, 'Confirm').click();
  await expect(toast(page, m['agency.withdrawn'])).toBeVisible();
  expect(mock.writes().at(-1)).toMatchObject({ method: 'POST', path: '/api/agencies/applications/app_create_new/withdraw', body: { expectedVersion: 1 } });
  await expect(button(page, m['agency.create'])).toBeEnabled();
  await expect(page.locator('[data-agency-application] [data-agency-status]')).toHaveText(m['agency.status.withdrawn']);
  await page.context().close();
});

test('non-member: a rejected creation shows the reason and reopens for editing', async ({ browser }) => {
  const rejected = creationApplication('REJECTED', 'The cover shows a third-party logo.');
  const { page, mock, m, enter } = await openApp(browser, 'en', { entry: { ...emptyEntry(), latestApplication: rejected }, myApplications: [rejected] });
  await enter();
  const latest = page.locator('[data-agency-application="CREATE_AGENCY"]');
  await expect(latest.locator('[data-agency-status]')).toHaveText(m['agency.status.rejected']);
  await expect(latest).toContainText('The cover shows a third-party logo.');
  await button(latest, m['agency.create.resubmit']).click();
  await expect(page.getByText(m['agency.create.rejected'])).toContainText('The cover shows a third-party logo.');
  const name = page.getByLabel(m['agency.form.name'], { exact: true });
  await expect(name).toHaveValue('Riyadh Legends');
  await name.fill('Riyadh Legends Club');
  await button(page, m['agency.create.resubmit']).click();
  await expect(toast(page, m['agency.create.submitted'])).toBeVisible();
  expect(mock.writes().at(-1)).toMatchObject({
    method: 'PUT', path: '/api/agencies/applications/app_create_1',
    body: { name: 'Riyadh Legends Club', intro: 'A new home for Riyadh players.', expectedVersion: 2 },
  });
  await expect(page.locator('[data-agency-application] [data-agency-status]')).toHaveText(m['agency.status.pending']);
  await page.context().close();
});

test('non-member: search, apply with a second confirmation, pending join request, withdraw', async ({ browser }) => {
  // The server says per agency whether this user may apply: here it does not offer the second "Night Owls".
  const search = [searchResult(nightOwls), searchResult(nightOwlsTwin, { allowedActions: [] }), searchResult(desertFalcons)];
  const { page, mock, m, enter } = await openApp(browser, 'en', { search });
  await enter();
  await button(page, m['agency.join']).click();
  const box = page.getByRole('searchbox', { name: m['agency.join.placeholder'] });
  await box.fill('zzz');
  await box.press('Enter');
  await expect(page.getByText(m['agency.join.empty'])).toBeVisible();
  // By name: two agencies share it. By ID: exactly one.
  await box.fill('Night Owls');
  await button(page, m['agency.search']).click();
  const results = page.locator('[data-agency-result]');
  await expect(results).toHaveCount(2);
  await box.fill('771045');
  await box.press('Enter');
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText('Deniz Yıldız');
  await box.fill('Night Owls');
  await box.press('Enter');
  await expect(results).toHaveCount(2);
  await expect(results.first()).toContainText('482913');
  await expect(results.first()).toContainText('Sara Al-Harbi');
  await expect(results.first()).toContainText('24');
  // Apply is shown only where the result allows it.
  await expect(button(results.first(), m['agency.join.apply'])).toBeVisible();
  await expect(button(results.nth(1), m['agency.join.apply'])).toHaveCount(0);
  await audit(page, 'join results');

  await button(results.first(), m['agency.join.apply']).click();
  const dialog = page.getByRole('dialog', { name: m['agency.join.confirm'] });
  // The confirmation names the agency, its ID and its owner, so same-name agencies cannot be mixed up.
  for (const text of ['Night Owls', '482913', 'Sara Al-Harbi']) await expect(dialog).toContainText(text);
  expect(mock.writes()).toHaveLength(0);
  await button(dialog, 'Back').click();
  expect(mock.writes()).toHaveLength(0);
  await button(results.first(), m['agency.join.apply']).click();
  await button(dialog, 'Confirm').click();
  await expect(toast(page, m['agency.join.submitted'])).toBeVisible();
  expect(mock.writes().map(call => call.path)).toEqual(['/api/agencies/ag_1/join-requests']);
  // The same agency cannot be applied to twice.
  await expect(results.first().locator('[data-agency-status]')).toHaveText(m['agency.status.pending']);
  await expect(button(results.first(), m['agency.join.apply'])).toHaveCount(0);

  await back(page);
  const latest = page.locator('[data-agency-application="JOIN_AGENCY"]');
  await expect(latest.locator('[data-agency-status]')).toHaveText(m['agency.status.pending']);
  for (const text of ['Night Owls', '482913', 'Sara Al-Harbi', m['agency.submittedAt'], m['agency.expiresAt']]) await expect(latest).toContainText(text);
  await button(latest, m['agency.withdraw']).click();
  await button(page.getByRole('dialog', { name: m['agency.withdraw.confirm'] }), 'Confirm').click();
  await expect(latest.locator('[data-agency-status]')).toHaveText(m['agency.status.withdrawn']);
  expect(mock.writes().at(-1)).toMatchObject({ method: 'POST', path: '/api/agencies/join-requests/app_join_new/withdraw', body: { expectedVersion: 1 } });

  // History stays available.
  await button(page, m['agency.viewAll']).click();
  await expect(heading(page, m['agency.myApplications'])).toBeVisible();
  await expect(page.locator('[data-agency-application]')).toHaveCount(1);
  await page.context().close();
});

test('non-member: invitations are summarised first; decline one, accept the other and land on the member page', async ({ browser }) => {
  const invitations = [invitation(nightOwls, people.me, 'inv_1'), invitation(desertFalcons, people.me, 'inv_2')];
  const { page, mock, m, enter } = await openApp(browser, 'en', {
    entry: { ...emptyEntry(), pendingInvitations: { count: 2, latest: invitations[0] } }, myInvitations: invitations,
  });
  await enter();
  const summary = page.locator('[data-agency-invitations]');
  await expect(summary).toContainText(m['agency.invitations']);
  await expect(summary).toContainText('2');
  await expect(summary).toContainText('Night Owls');
  // The summary comes before the two main actions.
  expect((await summary.boundingBox())!.y).toBeLessThan((await button(page, m['agency.create']).boundingBox())!.y);
  await summary.click();
  const rows = page.locator('[data-agency-invitation]');
  await expect(rows).toHaveCount(2);
  for (const text of ['Night Owls', '482913', 'Sara Al-Harbi', '24', m['agency.expiresAt']]) await expect(rows.first()).toContainText(text);
  for (const row of [rows.first(), rows.nth(1)]) {
    await expect(button(row, m['agency.invitation.accept'])).toBeVisible();
    await expect(button(row, m['agency.invitation.decline'])).toBeVisible();
  }
  await audit(page, 'my invitations');

  await button(rows.nth(1), m['agency.invitation.decline']).click();
  await expect(toast(page, m['agency.invitation.declined'])).toBeVisible();
  // The server keeps answered invitations in the list: the declined one stays, with its outcome and nothing to press.
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1).locator('[data-agency-status]')).toHaveText(m['agency.invite.declined']);
  await expect(rows.nth(1).getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: m['agency.invitation.accept'], exact: true })).toHaveCount(1);
  await button(rows.first(), m['agency.invitation.accept']).click();
  const dialog = page.getByRole('dialog', { name: m['agency.invitation.confirm'] });
  await expect(dialog).toContainText('482913');
  await button(dialog, 'Confirm').click();
  await expect(toast(page, m['agency.invitation.joined'])).toBeVisible();
  expect(mock.writes().map(call => [call.path, call.body])).toEqual([
    ['/api/agencies/invitations/inv_2/respond', { action: 'DECLINE', expectedVersion: 1 }],
    ['/api/agencies/invitations/inv_1/respond', { action: 'ACCEPT', expectedVersion: 1 }],
  ]);
  // Joined directly: the member page, with no create or join buttons.
  await expect(heading(page, m['agency.information'])).toBeVisible();
  await expect(button(page, m['agency.create'])).toHaveCount(0);
  await expect(button(page, m['agency.join'])).toHaveCount(0);
  await page.context().close();
});

test('non-member: during the cooldown search and history stay, creating, applying and accepting are closed', async ({ browser }) => {
  const left = leaveRequest('APPROVED', { leftAt: AGENCY_NOW - DAY + 3_600_000, platformDecision: { action: 'APPROVE', source: 'PLATFORM', decidedAt: AGENCY_NOW - DAY + 3_600_000 } });
  // During the cooldown the server offers neither applying nor accepting; an invitation can still be declined.
  const pending = { ...invitation(desertFalcons, people.me, 'inv_2'), allowedActions: ['DECLINE' as const] };
  const { page, mock, m, enter } = await openApp(browser, 'en', {
    entry: { ...emptyEntry(), allowedActions: [], cooldownUntil: AGENCY_NOW + 6 * DAY + 3 * 3_600_000, leaveRequest: left, pendingInvitations: { count: 1, latest: pending } },
    myInvitations: [pending],
    search: [searchResult(desertFalcons, { allowedActions: [] })],
  });
  await enter();
  const line = page.locator('[data-agency-cooldown]');
  // Riyadh time: 2026-12-21 15:00, and the remaining time.
  await expect(line).toContainText('2026/12/21 15:00');
  await expect(line).toContainText('6 days, 3 hours');
  await expect(button(page, m['agency.create'])).toBeDisabled();
  await expect(button(page, m['agency.join'])).toBeEnabled();

  await button(page, m['agency.join']).click();
  await page.getByRole('searchbox').fill('305518');
  await page.getByRole('searchbox').press('Enter');
  await expect(page.locator('[data-agency-result]')).toHaveCount(1);
  await expect(button(page, m['agency.join.apply'])).toHaveCount(0);
  await expect(page.locator('[data-agency-cooldown]')).toBeVisible();
  await back(page);

  await page.locator('[data-agency-invitations]').click();
  await expect(page.locator('[data-agency-invitation]')).toHaveCount(1);
  await expect(button(page, m['agency.invitation.accept'])).toHaveCount(0);
  await expect(button(page, m['agency.invitation.decline'])).toBeVisible();
  await expect(page.locator('[data-agency-cooldown]')).toBeVisible();
  expect(mock.writes()).toHaveLength(0);

  // A stale list that still offers both changes nothing: the cooldown clock closes them on the page too.
  mock.state.search = [searchResult(desertFalcons)];
  mock.state.myInvitations = [invitation(desertFalcons, people.me, 'inv_2')];
  await back(page);
  await page.locator('[data-agency-invitations]').click();
  await expect(page.locator('[data-agency-invitation]')).toHaveCount(1);
  await expect(button(page, m['agency.invitation.accept'])).toHaveCount(0);
  await back(page);
  await button(page, m['agency.join']).click();
  await page.getByRole('searchbox').fill('305518');
  await page.getByRole('searchbox').press('Enter');
  await expect(page.locator('[data-agency-result]')).toHaveCount(1);
  await expect(button(page, m['agency.join.apply'])).toHaveCount(0);
  expect(mock.writes()).toHaveLength(0);
  await page.context().close();
});

test('non-member: an account without a region is told why, and a dissolved agency is marked in the history', async ({ browser }) => {
  const old = { ...joinRequest({ ...nightOwlsTwin, status: 'DISSOLVED' as const }, people.me, 'app_join_old'), status: 'EXPIRED' as const, allowedActions: [] };
  const { page, mock, m, enter } = await openApp(browser, 'en', { entry: { ...emptyEntry(), region: null, allowedActions: [], latestApplication: old }, myApplications: [old] });
  await enter();
  await expect(page.getByText(m['agency.blocked.regionUnplaced'])).toBeVisible();
  await expect(button(page, m['agency.create'])).toBeDisabled();
  // Searching would only fail with AGENCY_REGION_UNPLACED, so Join is closed too.
  await expect(button(page, m['agency.join'])).toBeDisabled();
  const latest = page.locator('[data-agency-application="JOIN_AGENCY"]');
  await expect(latest.locator('[data-agency-dissolved]')).toHaveText(m['agency.status.dissolved']);
  await expect(button(latest, m['agency.withdraw'])).toHaveCount(0);
  await audit(page, 'no region');
  expect(mock.writes()).toHaveLength(0);
  await page.context().close();
});

test('member: Agency Information, copyable ID, identity tags, and no entry to create or join', async ({ browser }) => {
  const { page, m, enter } = await openApp(browser, 'en', { entry: memberEntry() });
  await enter();
  await expect(heading(page, m['agency.information'])).toBeVisible();
  await expect(heading(page, 'Night Owls')).toBeVisible();
  await expect(page.getByText(nightOwls.intro)).toBeVisible();
  const rows = page.locator('dl > div');
  await expect(rows.nth(0)).toContainText(m['agency.owner']);
  await expect(rows.nth(0)).toContainText('Sara Al-Harbi');
  await expect(rows.nth(1)).toContainText('24');
  await expect(rows.nth(2)).toContainText('2026/11/25 12:00');
  await button(page, m['agency.copyId']).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('482913');

  const members = page.locator('[data-agency-members] li');
  await expect(members).toHaveCount(5);
  await expect(members.nth(0).locator('[data-agency-tags]')).toHaveText(`${m['agency.tag.owner']} · ${m['agency.tag.player']}`);
  await expect(members.nth(1).locator('[data-agency-tags]')).toHaveText(m['agency.tag.player']);
  await expect(members.nth(2).locator('[data-agency-tags]')).toHaveText(m['agency.tag.user']);
  // A member has no way to remove anyone or to see another member's business data.
  await expect(button(page, m['agency.remove'])).toHaveCount(0);
  await expect(button(page, m['agency.create'])).toHaveCount(0);
  await expect(button(page, m['agency.join'])).toHaveCount(0);
  await expect(button(page, m['agency.leave'])).toBeVisible();
  await audit(page, 'member home');
  await page.context().close();
});

test('leave: reason, rules before submitting, each review stage, appeal, withdraw, then the cooldown', async ({ browser }) => {
  const { page, mock, m, enter } = await openApp(browser, 'en', { entry: memberEntry() });
  await enter();
  await button(page, m['agency.leave']).click();
  // Before submitting: both reviews, the 72-hour rule and appeal, membership meanwhile, the cooldown length.
  const rules = page.locator('[data-agency-leave-rules] li');
  await expect(rules).toHaveText([
    m['agency.leave.ruleReview'], m['agency.leave.ruleTimeout'], m['agency.leave.ruleMember'],
    m['agency.leave.ruleCooldown'].replace('{duration}', '7 days'),
  ]);
  const submit = button(page, m['agency.leave.submit']);
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(m['agency.error.fieldReasonCode']);
  expect(mock.writes()).toHaveLength(0);
  await page.getByRole('radio', { name: m['agency.leave.reason.noTime'] }).check();
  await page.getByLabel(m['agency.leave.noteLabel'], { exact: true }).fill('Exams until January.');
  await audit(page, 'leave form');

  // The network drops: nothing is lost, and the retry reuses the same idempotency key.
  mock.setOffline(true);
  await submit.click();
  await expect(toast(page, m['agency.error.generic'])).toBeVisible();
  await expect(page.getByLabel(m['agency.leave.noteLabel'], { exact: true })).toHaveValue('Exams until January.');
  mock.setOffline(false);
  await submit.click();
  await expect(toast(page, m['agency.leave.submitted'])).toBeVisible();
  const posts = mock.calls.filter(call => call.method === 'POST' && call.path === '/api/agencies/ag_1/leave-requests');
  expect(posts).toHaveLength(2);
  expect(posts[1].body).toEqual({ reasonCode: 'NO_TIME', note: 'Exams until January.' });
  expect(posts[1].idempotencyKey).toBe(posts[0].idempotencyKey);

  // Stage 1: waiting for the owner. Still a member; the 72-hour deadline is shown; withdraw is offered.
  const status = page.locator('[data-agency-status]');
  await expect(status).toHaveText(m['agency.leave.waitingOwner']);
  await expect(page.getByRole('listitem').filter({ hasText: m['agency.leave.stepOwner'] })).toHaveAttribute('aria-current', 'step');
  await expect(page.getByText(m['agency.leave.ownerDeadline'].replace('{date}', '\u20662026/12/18 12:00\u2069'))).toBeVisible();
  await expect(page.getByText(m['agency.leave.stillMember'])).toBeVisible();
  await expect(button(page, m['agency.leave.appeal'])).toHaveCount(0);
  await audit(page, 'leave waiting for owner');

  // A stale withdraw (the owner answered meanwhile) gets a 409 version conflict: the page says so and re-reads the latest state.
  mock.state.entry.leaveRequest = leaveRequest('OWNER_REJECTED', {
    requestId: 'leave_new', version: 2, ownerDecision: { action: 'REJECT', source: 'OWNER', reason: 'Please finish this week’s orders first.', decidedAt: AGENCY_NOW },
  });
  await button(page, m['agency.leave.withdraw']).click();
  await button(page.getByRole('dialog', { name: m['agency.leave.withdrawConfirm'] }), 'Confirm').click();
  await expect(toast(page, m['agency.error.conflict'])).toBeVisible();
  expect(mock.writes().at(-1)).toMatchObject({ path: '/api/agencies/leave-requests/leave_new/withdraw', body: { expectedVersion: 1 } });

  // Stage 2: refused by the owner. The reason and the appeal are shown; nothing was repeated automatically.
  await expect(status).toHaveText(m['agency.leave.ownerRejected']);
  await expect(page.getByText('Please finish this week’s orders first.')).toBeVisible();
  await expect(page.getByText(m['agency.leave.ownerRejectedLine'])).toBeVisible();
  expect(mock.writes().filter(call => call.path.endsWith('/withdraw'))).toHaveLength(1);
  await audit(page, 'leave refused by owner');
  await button(page, m['agency.leave.appeal']).click();
  await button(page.getByRole('dialog', { name: m['agency.leave.appealConfirm'] }), 'Confirm').click();
  await expect(toast(page, m['agency.leave.appealed'])).toBeVisible();
  expect(mock.writes().at(-1)).toMatchObject({ path: '/api/agencies/leave-requests/leave_new/appeal', body: { expectedVersion: 2 } });

  // Stage 3: with the platform after the appeal. Handing over is not leaving.
  await expect(status).toHaveText(m['agency.leave.waitingPlatform']);
  await expect(page.getByText(m['agency.leave.platformAfterAppeal'])).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: m['agency.leave.stepPlatform'] })).toHaveAttribute('aria-current', 'step');
  await expect(page.getByText(m['agency.leave.stillMember'])).toBeVisible();

  // The member home points at the request instead of offering to leave again.
  await back(page);
  const row = page.locator('[data-agency-leave-status]');
  await expect(row).toContainText(m['agency.leave.waitingPlatform']);
  await expect(button(page, m['agency.leave'])).toHaveCount(0);
  await row.click();

  // Withdraw before the final approval: membership unchanged, the form is back, no cooldown.
  await button(page, m['agency.leave.withdraw']).click();
  await button(page.getByRole('dialog', { name: m['agency.leave.withdrawConfirm'] }), 'Confirm').click();
  await expect(toast(page, m['agency.withdrawn'])).toBeVisible();
  await expect(button(page, m['agency.leave.submit'])).toBeEnabled();
  expect(mock.state.entry.cooldownUntil).toBeNull();

  // Other ways into the platform stage, then the platform's two answers.
  for (const [escalation, line] of [['OWNER_APPROVED', 'agency.leave.platformAfterOwner'], ['OWNER_TIMEOUT', 'agency.leave.platformAfterTimeout']] as const) {
    mock.state.entry.leaveRequest = leaveRequest('WAITING_PLATFORM', { escalation, escalatedAt: AGENCY_NOW - 3_600_000 });
    await enter();
    await page.locator('[data-agency-leave-status]').click();
    await expect(status).toHaveText(m['agency.leave.waitingPlatform']);
    await expect(page.getByText(m[line])).toBeVisible();
    // When it went to the platform is shown; after the 72 hours the owner's deadline line is gone.
    await expect(page.locator('dl > div').filter({ hasText: m['agency.leave.escalatedAt'] })).toContainText('2026/12/15 11:00');
    await expect(page.locator('[data-agency-leave-notes]')).not.toContainText('2026/12/18');
    await expect(page.getByText(m['agency.leave.stillMember'])).toBeVisible();
  }
  mock.state.entry = { ...memberEntry(), leaveRequest: leaveRequest('PLATFORM_REJECTED', { platformDecision: { action: 'REJECT', source: 'PLATFORM', reason: 'An order is still in dispute.', decidedAt: AGENCY_NOW } }) };
  await enter();
  await button(page, m['agency.leave']).click();
  await expect(page.getByText(m['agency.leave.platformRejectedLine'])).toContainText('An order is still in dispute.');
  await expect(button(page, m['agency.leave.submit'])).toBeEnabled();

  // Approved: no longer a member; the formal leave time and the cooldown are shown.
  mock.state.entry = {
    ...emptyEntry(), allowedActions: [], cooldownUntil: AGENCY_NOW + 7 * DAY,
    leaveRequest: leaveRequest('APPROVED', { leftAt: AGENCY_NOW, platformDecision: { action: 'APPROVE', source: 'PLATFORM', decidedAt: AGENCY_NOW } }),
  };
  await page.goto(app.origin);
  await page.getByRole('button', { name: meTab.en, exact: true }).first().click();
  await button(page, m['agency.center']).click();
  await expect(page.locator('[data-agency-cooldown]')).toContainText('2026/12/22 12:00');
  await expect(page.locator('[data-agency-cooldown]')).toContainText('7 days');
  await expect(button(page, m['agency.create'])).toBeDisabled();
  await page.context().close();
});

test('owner: overview, members with search, filters and the remove confirmation', async ({ browser }) => {
  const { page, mock, m, enter } = await openApp(browser, 'en', { entry: ownerEntry(), ...ownerQueues(), members: ownerMemberList.slice() });
  await enter();
  await expect(heading(page, m['agency.overview'])).toBeVisible();
  await expect(heading(page, 'Night Owls')).toBeVisible();
  // Members 24, players 9, to review 2 + 1 + 1.
  await expect(page.locator('[data-agency-stats] dd')).toHaveText(['24', '9', '4']);
  await expect(page.locator('[data-agency-stats] dt')).toHaveText([m['agency.members'], m['agency.players'], m['agency.todo']]);
  for (const name of ['agency.members', 'agency.invitations'] as const) await expect(button(page, m[name])).toBeVisible();
  await expect(page.getByRole('button', { name: m['agency.applications'] })).toContainText('4');
  await expect(button(page, m['agency.edit'])).toBeVisible();
  // Commission belongs to a later phase and has no entry.
  await expect(page.getByText(/commission/i)).toHaveCount(0);
  await audit(page, 'owner overview');

  // The owner cannot leave directly: transfer and dissolution are done by the platform.
  await button(page, m['agency.leave']).click();
  const notice = page.getByRole('dialog', { name: m['agency.leave'] });
  await expect(notice).toContainText(m['agency.leave.ownerNotice']);
  await button(notice, m['agency.close']).click();
  expect(mock.writes()).toHaveLength(0);

  await button(page, m['agency.members']).click();
  const rows = page.locator('[data-agency-members] li');
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0).locator('[data-agency-tags]')).toHaveText(`${m['agency.tag.owner']} · ${m['agency.tag.player']}`);
  // The owner's own row has no Remove; every other member's has.
  await expect(button(rows.nth(0), m['agency.remove'])).toHaveCount(0);
  await expect(page.getByRole('button', { name: m['agency.remove'], exact: true })).toHaveCount(4);
  await button(page, m['agency.members.players']).click();
  await expect(rows).toHaveCount(3);
  await button(page, m['agency.members.users']).click();
  await expect(rows).toHaveCount(2);
  await button(page, m['agency.members.all']).click();
  await page.getByRole('searchbox', { name: m['agency.members.search'] }).fill('U100455');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('عمر الفيصل');
  await page.getByRole('searchbox', { name: m['agency.members.search'] }).fill('lin');
  // The search is debounced: wait for the new result, not just for "one row".
  await expect(rows.first()).toContainText('Lina');
  await expect(rows).toHaveCount(1);
  await audit(page, 'owner members');

  // The confirmation shows who, their ID, and what removal means. Cancel changes nothing.
  await button(rows.first(), m['agency.remove']).click();
  const dialog = page.getByRole('dialog', { name: m['agency.remove.title'] });
  for (const text of ['Lina', 'U100318', m['agency.remove.consequence']]) await expect(dialog).toContainText(text);
  await audit(page, 'remove confirmation');
  await button(dialog, m['agency.cancel']).click();
  expect(mock.writes()).toHaveLength(0);
  await button(rows.first(), m['agency.remove']).click();
  await button(dialog, m['agency.remove']).dblclick();
  await expect(toast(page, m['agency.remove.done'])).toBeVisible();
  // Removal names this very membership, and a double press sends it once.
  expect(mock.writes().map(call => [call.method, call.path])).toEqual([['DELETE', '/api/agencies/ag_1/members/m_lina']]);
  await expect(page.getByText(m['agency.members.empty'])).toBeVisible();

  // The member already left on another device: 409, a specific line, and the list is read again.
  await page.getByRole('searchbox', { name: m['agency.members.search'] }).fill('');
  await expect(rows).toHaveCount(4);
  mock.state.members = mock.state.members.filter(member => member.membershipId !== 'm_deniz');
  await button(rows.last(), m['agency.remove']).click();
  await button(dialog, m['agency.remove']).click();
  await expect(toast(page, m['agency.error.memberGone'])).toBeVisible();
  await expect(rows).toHaveCount(3);
  await page.context().close();
});

test('owner: the three review queues — approve, reject with a required reason, 409 and 403', async ({ browser }) => {
  const { page, mock, m, enter } = await openApp(browser, 'en', { entry: ownerEntry(), ...ownerQueues() });
  await enter();
  await page.getByRole('button', { name: m['agency.applications'] }).click();
  const rows = page.locator('[data-agency-review]');
  const approveDialog = (key: 'agency.review.approveJoinConfirm' | 'agency.review.approvePlayerConfirm' | 'agency.review.approveLeaveConfirm') => page.getByRole('dialog', { name: m[key] });
  const rejectDialog = page.getByRole('dialog', { name: m['agency.review.rejectTitle'] });

  // Join Requests.
  await expect(button(page, m['agency.review.shortJoin'])).toHaveAttribute('aria-pressed', 'true');
  await expect(rows).toHaveCount(2);
  for (const text of ['Kai', 'U100702', m['agency.tag.user'], m['agency.submittedAt']]) await expect(rows.first()).toContainText(text);
  await audit(page, 'join requests');
  await button(rows.first(), m['agency.review.approve']).click();
  await expect(approveDialog('agency.review.approveJoinConfirm')).toContainText('Kai');
  await button(approveDialog('agency.review.approveJoinConfirm'), 'Confirm').dblclick();
  await expect(toast(page, m['agency.review.approved'])).toBeVisible();
  await expect(rows).toHaveCount(1);
  expect(mock.writes().map(call => [call.path, call.body])).toEqual([
    ['/api/agencies/join-requests/app_join_kai/decision', { action: 'APPROVE', expectedVersion: 1 }],
  ]);

  // Rejecting needs a reason: empty is stopped on the page, blank is refused by the server (422) and kept.
  await button(rows.first(), m['agency.review.reject']).click();
  await audit(page, 'reject dialog');
  await button(rejectDialog, m['agency.review.reject']).click();
  await expect(rejectDialog.getByRole('alert')).toHaveText(m['agency.error.fieldReason']);
  expect(mock.writes()).toHaveLength(1);
  mock.fail('POST', /join-requests\/app_join_omar\/decision$/, 422, { error: { code: AGENCY_ERROR_CODES.REASON_REQUIRED, message: 'x', details: { field: 'reason' } } });
  await rejectDialog.getByRole('textbox').fill('Not in our schedule');
  await button(rejectDialog, m['agency.review.reject']).click();
  await expect(rejectDialog.getByRole('alert')).toHaveText(m['agency.error.fieldReason']);
  await expect(rejectDialog.getByRole('textbox')).toHaveValue('Not in our schedule');
  await rejectDialog.getByRole('textbox').fill('We only take evening players.');
  await button(rejectDialog, m['agency.review.reject']).click();
  await expect(toast(page, m['agency.review.rejected'])).toBeVisible();
  expect(mock.writes().at(-1)).toMatchObject({
    path: '/api/agencies/join-requests/app_join_omar/decision', body: { action: 'REJECT', expectedVersion: 1, reason: 'We only take evening players.' },
  });
  await expect(page.getByText(m['agency.review.emptyJoin'])).toBeVisible();

  // Player Applications: the platform decided first (409). One line, the queue is re-read, nothing is resent.
  await button(page, m['agency.review.shortPlayer']).click();
  await expect(rows).toHaveCount(1);
  for (const text of ['Lina', m['agency.review.playerFirst'], 'Valorant']) await expect(rows.first()).toContainText(text);
  await audit(page, 'player applications');

  // Details: what Lina sent, read fresh. The screenshots and the unapproved cover are read with the sign-in token.
  await button(rows.first(), m['agency.viewDetails']).click();
  const sheet = page.getByRole('dialog', { name: m['agency.player.detailTitle'] });
  for (const text of ['Lina', 'U100318', 'Valorant', 'Lina#7781', 'Diamond 2', 'Controller', 'Middle East', 'Calm shot-caller', 'Three seasons in Diamond.', 'Ranked duo', '120']) {
    await expect(sheet).toContainText(text);
  }
  await expect(sheet.locator('img[src^="blob:"]')).toHaveCount(3);
  await expect(sheet.locator('[data-private-image="placeholder"]')).toHaveCount(0);
  const privateReads = mock.calls.filter(call => /\/api\/player\/(applications\/A17\/evidence|covers)\//.test(call.path));
  // (React's development double-mount can read each twice; what matters is which, and that all carried the token.)
  expect([...new Set(privateReads.map(call => call.path))].sort()).toEqual(['/api/player/applications/A17/evidence/0', '/api/player/applications/A17/evidence/1', '/api/player/covers/player%2Flina-valorant.png']);
  expect(privateReads.every(call => call.authorized)).toBe(true);
  await audit(page, 'player application details');
  await button(sheet, m['agency.close']).click();
  await expect(sheet).toHaveCount(0);
  expect(mock.writes().filter(call => call.path.includes('/player/'))).toHaveLength(0);

  // The right to review it is gone (the member left, or ownership moved): only "No permission", nothing of the application.
  mock.state.playerDetails = {};
  await button(rows.first(), m['agency.viewDetails']).click();
  await expect(sheet.getByRole('alert')).toHaveText(m['agency.player.noAccess']);
  await expect(sheet.locator('[data-agency-player-detail], img')).toHaveCount(0);
  await expect(sheet).not.toContainText('Lina#7781');
  const reads = mock.calls.filter(call => call.path === '/api/agencies/ag_1/player-applications').length;
  await button(sheet, m['agency.close']).click();
  // Closing re-reads the queue, so a row the owner can no longer act on does not linger.
  await expect.poll(() => mock.calls.filter(call => call.path === '/api/agencies/ag_1/player-applications').length).toBeGreaterThan(reads);
  mock.state.playerDetails = { A17: playerApplicationDetail() };

  const before = mock.writes().length;
  mock.fail('POST', /player\/applications\/A17\/decision$/, 409, { error: { code: PLAYER_APPLICATION_ERROR_CODES.ALREADY_DECIDED, message: 'x' } });
  mock.state.playerApplications = [];
  await button(rows.first(), m['agency.review.approve']).click();
  await button(approveDialog('agency.review.approvePlayerConfirm'), 'Confirm').click();
  await expect(toast(page, m['agency.error.alreadyDecided'])).toBeVisible();
  await expect(page.getByText(m['agency.review.emptyPlayer'])).toBeVisible();
  expect(mock.writes().slice(before).map(call => [call.path, call.body])).toEqual([
    ['/api/player/applications/A17/decision', { action: 'APPROVE', expectedVersion: 3 }],
  ]);

  // Leave Requests: agreeing forwards to the platform for the final approval.
  await button(page, m['agency.review.shortLeave']).click();
  await expect(rows).toHaveCount(1);
  for (const text of ['Deniz Yıldız', m['agency.leave.reason.joinAnother'], 'Moving to a friend’s agency.', '2026/12/18 06:00']) await expect(rows.first()).toContainText(text);
  await audit(page, 'leave requests');
  await button(rows.first(), m['agency.review.approve']).click();
  await expect(approveDialog('agency.review.approveLeaveConfirm')).toContainText(m['agency.review.approveLeaveNote']);
  await button(approveDialog('agency.review.approveLeaveConfirm'), 'Confirm').click();
  await expect(toast(page, m['agency.review.leaveForwarded'])).toBeVisible();
  expect(mock.writes().at(-1)).toMatchObject({ path: '/api/agencies/leave-requests/leave_deniz/decision', body: { action: 'APPROVE', expectedVersion: 1 } });
  await expect(page.getByText(m['agency.review.emptyLeave'])).toBeVisible();

  // Ownership was taken away meanwhile: 403 closes the page; no queue row stays on screen.
  Object.assign(mock.state, ownerQueues());
  await button(page, m['agency.review.shortJoin']).click();
  await expect(rows).toHaveCount(2);
  mock.fail('POST', /join-requests\/app_join_kai\/decision$/, 403, { error: { code: AGENCY_ERROR_CODES.FORBIDDEN, message: 'x' } });
  mock.state.entry = memberEntry();
  await button(rows.first(), m['agency.review.approve']).click();
  await button(approveDialog('agency.review.approveJoinConfirm'), 'Confirm').click();
  await expect(page.locator('[data-agency-page]').getByRole('alert')).toHaveText(m['agency.error.forbidden']);
  await expect(rows).toHaveCount(0);
  await expect(button(page, m['agency.review.approve'])).toHaveCount(0);
  await page.context().close();
});

test('owner: invite by public user ID after checking who it is; edit the agency and see it under review', async ({ browser }) => {
  const { page, mock, m, enter } = await openApp(browser, 'en', { entry: ownerEntry(), ...ownerQueues() });
  await enter();
  await button(page, m['agency.invitations']).click();
  const sent = page.locator('[data-agency-invitation]');
  await expect(sent).toHaveCount(4);
  // Each row: sent time, expiry and the result.
  for (const text of ['Kai', m['agency.invite.sentAt'], '2026/12/14 12:00', m['agency.expiresAt'], '2026/12/21 12:00']) await expect(sent.first()).toContainText(text);
  await expect(sent.locator('[data-agency-status]')).toHaveText([
    m['agency.invite.pending'], m['agency.invite.accepted'], m['agency.invite.declined'], m['agency.status.expired'],
  ]);
  // Revoke is offered exactly where the invitation allows it: the one still waiting for a reply.
  await expect(button(page, m['agency.invite.revoke'])).toHaveCount(1);
  await expect(button(sent.first(), m['agency.invite.revoke'])).toBeVisible();

  const box = page.getByRole('searchbox', { name: m['agency.invite.placeholder'] });
  await box.fill('U999999');
  await box.press('Enter');
  await expect(page.getByText(m['agency.invite.notFound'])).toBeVisible();
  await expect(button(page, m['agency.invite.send'])).toHaveCount(0);
  await box.fill('U100671');
  await button(page, m['agency.search']).click();
  const candidate = page.locator('[data-agency-invitee]');
  // Avatar, nickname and ID are shown before anything is sent.
  await expect(candidate).toContainText('Deniz Yıldız');
  await expect(candidate).toContainText('U100671');
  await expect(candidate.locator('img')).toBeVisible();
  expect(mock.writes()).toHaveLength(0);
  await audit(page, 'owner invitations');
  await button(candidate, m['agency.invite.send']).dblclick();
  await expect(toast(page, m['agency.invite.sent'])).toBeVisible();
  expect(mock.writes().map(call => [call.path, call.body])).toEqual([['/api/agencies/ag_1/invitations', { userId: 'U100671' }]]);
  await expect(sent).toHaveCount(5);
  await expect(sent.first()).toContainText('Deniz Yıldız');
  await expect(sent.first().locator('[data-agency-status]')).toHaveText(m['agency.invite.pending']);
  await expect(candidate).toHaveCount(0);

  // Revoke asks first, naming who was invited. Going back sends nothing.
  const kai = sent.filter({ hasText: 'Kai' });
  await button(kai, m['agency.invite.revoke']).click();
  const revokeDialog = page.getByRole('dialog', { name: m['agency.invite.revokeConfirm'] });
  for (const text of ['Kai', 'U100702']) await expect(revokeDialog).toContainText(text);
  await audit(page, 'revoke confirmation');
  await button(revokeDialog, 'Back').click();
  expect(mock.writes()).toHaveLength(1);
  await button(kai, m['agency.invite.revoke']).click();
  await button(revokeDialog, 'Confirm').dblclick();
  await expect(toast(page, m['agency.invite.revokeDone'])).toBeVisible();
  expect(mock.writes().slice(1).map(call => [call.method, call.path, call.body])).toEqual([
    ['POST', '/api/agencies/invitations/inv_kai/revoke', { expectedVersion: 1 }],
  ]);
  await expect(kai.locator('[data-agency-status]')).toHaveText(m['agency.invite.revoked']);
  await expect(button(kai, m['agency.invite.revoke'])).toHaveCount(0);

  // The invited user answered on their side first: 409, one line, the list is read again, nothing is resent.
  const deniz = sent.filter({ hasText: 'Deniz Yıldız' }).first();
  const target = mock.state.sentInvitations.find(item => item.invitationId === 'inv_new_U100671')!;
  Object.assign(target, { status: 'ACCEPTED', version: 2, respondedAt: AGENCY_NOW, allowedActions: [] });
  await button(deniz, m['agency.invite.revoke']).click();
  await button(revokeDialog, 'Confirm').click();
  await expect(toast(page, m['agency.error.invitationUnavailable'])).toBeVisible();
  await expect(deniz.locator('[data-agency-status]')).toHaveText(m['agency.invite.accepted']);
  await expect(button(page, m['agency.invite.revoke'])).toHaveCount(0);
  expect(mock.writes().filter(call => call.path.endsWith('/revoke'))).toHaveLength(2);
  await back(page);

  // Edit Agency: name, cover and intro only. After submitting it is under review and the approved profile stays.
  await button(page, m['agency.edit']).click();
  const name = page.getByLabel(m['agency.form.name'], { exact: true });
  await expect(name).toHaveValue('Night Owls');
  await expect(page.getByLabel(m['agency.form.intro'], { exact: true })).toHaveValue(nightOwls.intro);
  await audit(page, 'edit agency');
  await name.fill('Night Owls Arabia');
  await button(page, m['agency.edit.submit']).dblclick();
  await expect(toast(page, m['agency.edit.submitted'])).toBeVisible();
  expect(mock.writes().at(-1)).toMatchObject({ path: '/api/agencies/ag_1/profile-changes', body: { name: 'Night Owls Arabia', intro: nightOwls.intro } });
  expect(mock.writes().filter(call => call.path.endsWith('/profile-changes'))).toHaveLength(1);
  await expect(page.locator('[data-agency-status]')).toHaveText(m['agency.edit.pending']);
  await expect(page.getByText(m['agency.edit.pendingNote'])).toBeVisible();
  await expect(page.locator('[data-agency-pending-change]')).toContainText('Night Owls Arabia');
  await expect(name).toHaveCount(0);
  await back(page);
  // The overview keeps the approved profile, with "Under review" on the edit row.
  await expect(heading(page, 'Night Owls')).toBeVisible();
  await expect(page.getByText('Night Owls Arabia')).toHaveCount(0);
  await expect(page.locator('[data-agency-edit-status]')).toHaveText(m['agency.edit.pending']);
  await page.context().close();
});

test('covers: a live agency cover loads openly; one under review or refused is read with the sign-in token, and falls back to the placeholder', async ({ browser }) => {
  const pending = creationApplication('PENDING_REVIEW');
  const { page, mock, m, enter } = await openApp(browser, 'en', { entry: { ...emptyEntry(), allowedActions: [], latestApplication: pending }, myApplications: [pending] });
  const coverReads = () => mock.calls.filter(call => call.path.startsWith('/api/agencies/covers/'));
  const pageAlerts = page.locator('[data-agency-page]').getByRole('alert');

  // Pending creation: the cover is not public yet. It arrives over an authorised request and is shown from memory.
  await enter();
  await button(page, m['agency.viewDetails']).click();
  const cover = page.locator('[data-agency-page] img');
  await expect(cover).toHaveAttribute('src', /^blob:/);
  // (React's development double-mount can read it twice; every read carried the token.)
  expect([...new Set(coverReads().map(call => call.path))]).toEqual(['/api/agencies/covers/agency%2Friyadh-legends.png']);
  expect(coverReads().every(call => call.authorized)).toBe(true);
  expect(await cover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(1);

  // It cannot be read (gone, or the viewer lost access): the placeholder, and no error anywhere on the page.
  mock.state.covers = { 'agency/night-owls.png': 'PUBLIC' };
  await enter();
  await button(page, m['agency.viewDetails']).click();
  await expect(page.locator('[data-private-image="placeholder"]')).toHaveAttribute('src', '/default-cover.svg');
  await expect(page.locator('[data-agency-status]')).toHaveText(m['agency.status.pending']);
  await expect(pageAlerts).toHaveCount(0);
  await expect(page.getByText(m['agency.loadFailed'])).toHaveCount(0);
  await audit(page, 'pending cover unreadable');

  // Refused creation, reopened for editing: its cover is read the same way.
  mock.state.covers = { 'agency/night-owls.png': 'PUBLIC', 'agency/riyadh-legends.png': 'RESTRICTED', 'agency/night-owls-new.png': 'RESTRICTED' };
  const rejected = creationApplication('REJECTED', 'The cover shows a third-party logo.');
  mock.state.entry = { ...emptyEntry(), latestApplication: rejected };
  await enter();
  await button(page, m['agency.create.resubmit']).first().click();
  await expect(page.locator('form img')).toHaveAttribute('src', /^blob:/);
  expect(coverReads().at(-1)).toMatchObject({ path: '/api/agencies/covers/agency%2Friyadh-legends.png', authorized: true });

  // A member's agency: the approved cover is public and loads as a plain image, with no token attached.
  mock.state.entry = memberEntry();
  const before = coverReads().length;
  await enter();
  const live = page.locator('[data-agency-page] img').first();
  await expect(live).toHaveAttribute('src', coverPath('agency/night-owls.png'));
  await expect.poll(() => live.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(1);
  expect(coverReads().slice(before).map(call => [call.path, call.authorized])).toContainEqual(['/api/agencies/covers/agency%2Fnight-owls.png', false]);

  // Owner with a change under review: the overview keeps the approved cover; the Edit page reads the submitted one with the token.
  const owner = ownerEntry();
  owner.owner!.profileChange = profileChange({ name: 'Night Owls Arabia', coverUrl: coverPath('agency/night-owls-new.png'), intro: nightOwls.intro });
  mock.state.entry = owner;
  await enter();
  await expect(page.locator('[data-agency-page] img').first()).toHaveAttribute('src', coverPath('agency/night-owls.png'));
  await page.getByRole('button', { name: m['agency.edit'] }).click();
  await expect(page.locator('[data-agency-pending-change] img')).toHaveAttribute('src', /^blob:/);
  expect(coverReads().at(-1)).toMatchObject({ path: '/api/agencies/covers/agency%2Fnight-owls-new.png', authorized: true });
  await page.context().close();
});

test('my invitations: answered and lapsed ones stay listed with their outcome; only a waiting one can be answered', async ({ browser }) => {
  const mine = [
    invitation(nightOwls, people.me, 'inv_1'),
    invitation(desertFalcons, people.me, 'inv_2', 'DECLINED'),
    invitation(nightOwlsTwin, people.me, 'inv_3', 'EXPIRED'),
    invitation(nightOwlsTwin, people.me, 'inv_4', 'REVOKED'),
  ];
  const { page, mock, m, enter } = await openApp(browser, 'en', { entry: { ...emptyEntry(), pendingInvitations: { count: 1, latest: mine[0] } }, myInvitations: mine });
  await enter();
  await page.locator('[data-agency-invitations]').click();
  const rows = page.locator('[data-agency-invitation]');
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText(m['agency.expiresAt']);
  await expect(rows.first().getByRole('button')).toHaveCount(2);
  await expect(rows.locator('[data-agency-status]')).toHaveText([m['agency.invite.declined'], m['agency.status.expired'], m['agency.invite.revoked']]);
  await expect(page.getByRole('button', { name: m['agency.invitation.accept'], exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: m['agency.invitation.decline'], exact: true })).toHaveCount(1);
  await audit(page, 'my invitations with history');
  expect(mock.writes()).toHaveLength(0);
  await page.context().close();
});

for (const locale of ['en', 'ar', 'tr'] as const) {
  test(`delete account: an agency owner is told to contact support to transfer or dissolve first (${locale})`, async ({ browser }) => {
    const { page, context } = await openApp(browser, locale, { entry: ownerEntry() });
    const copy = accountDeletionCopy(locale);
    const posts: string[] = [];
    // The real route answers this for the owner of a live agency (backend/routes/accountDeletion.ts).
    await page.route('**/api/account/deletion**', route => {
      if (route.request().method() !== 'GET') posts.push(route.request().url());
      return route.request().method() === 'GET'
        ? route.fulfill({ json: { balance: 0, diamonds: 0, revision: '0'.repeat(64), frozenCoins: 0, blocker: 'DELETION_AGENCY_OWNER', reviewRequired: false, coolingDays: 7 } })
        : route.fulfill({ status: 409, json: { error: { code: 'DELETION_AGENCY_OWNER', message: 'DELETION_AGENCY_OWNER' } } });
    });
    await page.goto(app.origin);
    await page.getByRole('button', { name: meTab[locale], exact: true }).first().click();
    await page.getByRole('button', { name: locale === 'ar' ? 'الإعدادات' : locale === 'tr' ? 'Ayarlar' : 'Settings', exact: true }).click();
    await page.getByRole('button', { name: copy.title, exact: true }).click();
    const notice = page.locator('[data-deletion-blocker="DELETION_AGENCY_OWNER"]');
    await expect(notice).toContainText(copy.agencyOwner);
    await expect(notice.getByRole('button', { name: copy.contact })).toBeVisible();
    // A 44 px tap target, and the page is painted to the bottom of the screen.
    expect((await notice.getByRole('button', { name: copy.contact }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.locator('[data-deletion-page]').evaluate(node => ({
      background: getComputedStyle(node).backgroundColor, fills: node.getBoundingClientRect().height >= window.innerHeight,
    }))).toEqual({ background: 'rgb(16, 17, 20)', fills: true });
    // Only the owner line is shown, not the general "pending orders" one, and nothing can be sent.
    await expect(page.getByText(copy.blocked)).toHaveCount(0);
    await expect(page.getByRole('button', { name: copy.send })).toBeDisabled();
    await expect(page.getByRole('button', { name: copy.submit })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(posts).toEqual([]);
    if (shotDir) {
      mkdirSync(shotDir, { recursive: true });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(shotDir, `${locale}-31-delete-account-owner.png`) });
    }
    await context.close();
  });
}

// --- Every page in three languages on a phone screen: layout checks, and screenshots on request ---------

type Scene = {
  name: string;
  /** Also photographed in Arabic and Turkish. */
  key?: boolean;
  state: () => Partial<AgencyMockState>;
  open?: (page: Page, m: Copy) => Promise<void>;
  ready: (page: Page, m: Copy) => Locator;
};

const searchable = () => [nightOwls, nightOwlsTwin, desertFalcons].map(agency => searchResult(agency));
const twoInvitations = () => [invitation(nightOwls, people.me, 'inv_1'), invitation(desertFalcons, people.me, 'inv_2')];
const cooldownEntry = () => ({
  ...emptyEntry(), allowedActions: [], cooldownUntil: AGENCY_NOW + 6 * DAY + 3 * 3_600_000,
  leaveRequest: leaveRequest('APPROVED', { leftAt: AGENCY_NOW - DAY + 3 * 3_600_000 }),
  latestApplication: { ...joinRequest(nightOwls, people.me), status: 'APPROVED' as const, allowedActions: [] },
});
const rejectedCreation = () => creationApplication('REJECTED', 'The cover shows a third-party logo.');
const ownerRejected = () => leaveRequest('OWNER_REJECTED', { ownerDecision: { action: 'REJECT', source: 'OWNER', reason: 'Please finish this week’s orders first.', decidedAt: AGENCY_NOW } });
const tap = (name: keyof Copy) => async (page: Page, m: Copy) => { await page.getByRole('button', { name: m[name], exact: true }).first().click(); };
const searchFor = (text: string) => async (page: Page, m: Copy) => {
  await page.getByRole('button', { name: m['agency.join'], exact: true }).click();
  await page.getByRole('searchbox').fill(text);
  await page.getByRole('searchbox').press('Enter');
};
const openReview = (tab: 'agency.review.shortJoin' | 'agency.review.shortPlayer' | 'agency.review.shortLeave') => async (page: Page, m: Copy) => {
  await page.getByRole('button', { name: m['agency.applications'] }).click();
  await page.getByRole('button', { name: m[tab], exact: true }).click();
};

const scenes: Scene[] = [
  { name: '01-home-can-apply', state: () => ({}), ready: (page, m) => button(page, m['agency.create']) },
  { name: '02-home-creation-pending', state: () => ({ entry: { ...emptyEntry(), allowedActions: [], latestApplication: creationApplication('PENDING_REVIEW') } }),
    ready: page => page.locator('[data-agency-application="CREATE_AGENCY"]') },
  { name: '03-home-creation-rejected', state: () => ({ entry: { ...emptyEntry(), latestApplication: rejectedCreation() } }),
    ready: page => page.locator('[data-agency-application="CREATE_AGENCY"]') },
  { name: '04-home-join-pending', state: () => ({ entry: { ...emptyEntry(), latestApplication: joinRequest(nightOwls, people.me) } }),
    ready: page => page.locator('[data-agency-application="JOIN_AGENCY"]') },
  { name: '05-home-invited', key: true, state: () => ({ entry: { ...emptyEntry(), pendingInvitations: { count: 2, latest: twoInvitations()[0] } }, myInvitations: twoInvitations() }),
    ready: page => page.locator('[data-agency-invitations]') },
  { name: '06-home-cooldown', key: true, state: () => ({ entry: cooldownEntry() }), ready: page => page.locator('[data-agency-cooldown]') },
  { name: '07-create-form', state: () => ({}), open: tap('agency.create'), ready: (page, m) => button(page, m['agency.create.submit']) },
  { name: '08-create-pending-details', key: true, state: () => ({ entry: { ...emptyEntry(), allowedActions: [], latestApplication: creationApplication('PENDING_REVIEW') } }),
    open: tap('agency.viewDetails'), ready: (page, m) => button(page, m['agency.withdraw']) },
  { name: '09-create-rejected-edit', state: () => ({ entry: { ...emptyEntry(), latestApplication: rejectedCreation() } }),
    open: tap('agency.create.resubmit'), ready: (page, m) => page.getByLabel(m['agency.form.name'], { exact: true }) },
  { name: '01b-home-no-region', state: () => ({ entry: { ...emptyEntry(), region: null, allowedActions: [] } }), ready: (page, m) => page.getByText(m['agency.blocked.regionUnplaced']) },
  { name: '10-join-results', state: () => ({ search: searchable() }), open: searchFor('Night Owls'), ready: page => page.locator('[data-agency-result]').nth(1) },
  { name: '11-join-confirm', key: true, state: () => ({ search: searchable() }),
    open: async (page, m) => { await searchFor('305518')(page, m); await page.getByRole('button', { name: m['agency.join.apply'], exact: true }).click(); },
    ready: (page, m) => page.getByRole('dialog', { name: m['agency.join.confirm'] }) },
  { name: '12-my-invitations', state: () => ({ entry: { ...emptyEntry(), pendingInvitations: { count: 2, latest: twoInvitations()[0] } }, myInvitations: twoInvitations() }),
    open: async page => { await page.locator('[data-agency-invitations]').click(); }, ready: page => page.locator('[data-agency-invitation]').nth(1) },
  { name: '13-my-applications', state: () => {
    const rows = [joinRequest(nightOwls, people.me), rejectedCreation(), { ...joinRequest(desertFalcons, people.me, 'app_join_old'), status: 'EXPIRED' as const, allowedActions: [] }];
    return { entry: { ...emptyEntry(), latestApplication: rows[0] }, myApplications: rows };
  }, open: tap('agency.viewAll'), ready: page => page.locator('[data-agency-application]').nth(2) },
  { name: '14-member-home', key: true, state: () => ({ entry: memberEntry() }), ready: page => page.locator('[data-agency-members] li').nth(4) },
  { name: '15-leave-form', state: () => ({ entry: memberEntry() }), open: tap('agency.leave'), ready: (page, m) => button(page, m['agency.leave.submit']) },
  { name: '16-leave-waiting-owner', key: true, state: () => ({ entry: { ...memberEntry(), allowedActions: [], leaveRequest: leaveRequest('WAITING_OWNER') } }),
    open: async page => { await page.locator('[data-agency-leave-status]').click(); }, ready: (page, m) => button(page, m['agency.leave.withdraw']) },
  { name: '17-leave-owner-rejected', state: () => ({ entry: { ...memberEntry(), allowedActions: [], leaveRequest: ownerRejected() } }),
    open: async page => { await page.locator('[data-agency-leave-status]').click(); }, ready: (page, m) => button(page, m['agency.leave.appeal']) },
  { name: '18b-leave-after-72-hours', key: true, state: () => ({ entry: { ...memberEntry(), allowedActions: [], leaveRequest: leaveRequest('WAITING_PLATFORM', { escalation: 'OWNER_TIMEOUT', escalatedAt: AGENCY_NOW - 3_600_000, submittedAt: AGENCY_NOW - 73 * 3_600_000, ownerDeadlineAt: AGENCY_NOW - 3_600_000 }) } }),
    open: async page => { await page.locator('[data-agency-leave-status]').click(); }, ready: (page, m) => page.getByText(m['agency.leave.platformAfterTimeout']) },
  { name: '18-leave-waiting-platform', state: () => ({ entry: { ...memberEntry(), allowedActions: [], leaveRequest: leaveRequest('WAITING_PLATFORM', { escalation: 'OWNER_APPROVED' }) } }),
    open: async page => { await page.locator('[data-agency-leave-status]').click(); }, ready: (page, m) => page.getByText(m['agency.leave.platformAfterOwner']) },
  { name: '19-owner-overview', key: true, state: () => ({ entry: ownerEntry(), ...ownerQueues() }), ready: page => page.locator('[data-agency-stats]') },
  { name: '20-owner-leave-notice', state: () => ({ entry: ownerEntry() }), open: tap('agency.leave'), ready: (page, m) => page.getByRole('dialog', { name: m['agency.leave'] }) },
  { name: '21-owner-members', key: true, state: () => ({ entry: ownerEntry(), members: ownerMemberList.slice() }), open: tap('agency.members'), ready: page => page.locator('[data-agency-members] li').nth(4) },
  { name: '22-owner-remove-confirm', state: () => ({ entry: ownerEntry(), members: ownerMemberList.slice() }),
    open: async (page, m) => { await tap('agency.members')(page, m); await page.getByRole('button', { name: m['agency.remove'], exact: true }).first().click(); },
    ready: (page, m) => page.getByRole('dialog', { name: m['agency.remove.title'] }) },
  { name: '23-owner-join-requests', key: true, state: () => ({ entry: ownerEntry(), ...ownerQueues() }), open: openReview('agency.review.shortJoin'), ready: page => page.locator('[data-agency-review="JOIN"]').nth(1) },
  { name: '24-owner-player-applications', state: () => ({ entry: ownerEntry(), ...ownerQueues() }), open: openReview('agency.review.shortPlayer'), ready: page => page.locator('[data-agency-review="PLAYER"]') },
  { name: '24b-owner-player-application-details', key: true, state: () => ({ entry: ownerEntry(), ...ownerQueues() }),
    open: async (page, m) => { await openReview('agency.review.shortPlayer')(page, m); await page.getByRole('button', { name: m['agency.viewDetails'], exact: true }).click(); },
    ready: page => page.locator('[data-agency-player-detail] img[src^="blob:"]').first() },
  { name: '25-owner-leave-requests', key: true, state: () => ({ entry: ownerEntry(), ...ownerQueues() }), open: openReview('agency.review.shortLeave'), ready: page => page.locator('[data-agency-review="LEAVE"]') },
  { name: '26-owner-reject-reason', state: () => ({ entry: ownerEntry(), ...ownerQueues() }),
    open: async (page, m) => { await openReview('agency.review.shortJoin')(page, m); await page.getByRole('button', { name: m['agency.review.reject'], exact: true }).first().click(); },
    ready: (page, m) => page.getByRole('dialog', { name: m['agency.review.rejectTitle'] }) },
  { name: '27-owner-invitations', key: true, state: () => ({ entry: ownerEntry(), ...ownerQueues() }),
    open: async (page, m) => { await tap('agency.invitations')(page, m); await page.getByRole('searchbox').fill('U100671'); await page.getByRole('searchbox').press('Enter'); },
    ready: page => page.locator('[data-agency-invitee]') },
  // A long user ID is cut at its own end in Arabic too, and the empty box follows the page direction.
  { name: '27c-owner-invitations-long-id', state: () => {
    const queues = ownerQueues();
    const long = 'user_533cd665-ef6f-4a81-96cf-6771674c0048';
    return { entry: ownerEntry(), ...queues, sentInvitations: queues.sentInvitations.map((item, index) => index ? item : { ...item, invitee: { ...item.invitee, userId: long } }) };
  }, open: tap('agency.invitations'), ready: page => page.locator('[data-agency-invitation]').first() },
  { name: '27b-owner-revoke-confirm', state: () => ({ entry: ownerEntry(), ...ownerQueues() }),
    open: async (page, m) => { await tap('agency.invitations')(page, m); await page.getByRole('button', { name: m['agency.invite.revoke'], exact: true }).click(); },
    ready: (page, m) => page.getByRole('dialog', { name: m['agency.invite.revokeConfirm'] }) },
  { name: '28-owner-edit-form', state: () => ({ entry: ownerEntry() }), open: tap('agency.edit'), ready: (page, m) => button(page, m['agency.edit.submit']) },
  { name: '29-owner-edit-under-review', key: true, state: () => {
    const entry = ownerEntry();
    entry.owner!.profileChange = profileChange({ name: 'Night Owls Arabia', coverUrl: coverPath('agency/night-owls-new.png'), intro: 'Evening squads, now with a Saturday tournament.' });
    return { entry };
  // The row's name now ends with its status ("Edit Agency Under review").
  }, open: async (page, m) => { await page.getByRole('button', { name: m['agency.edit'] }).click(); }, ready: page => page.locator('[data-agency-status]') },
];

for (const locale of ['en', 'ar', 'tr'] as const) {
  test(`every agency page fits a phone screen with 44 px controls in ${locale}`, async ({ browser }) => {
    test.setTimeout(420_000);
    const { page, mock, m, enter } = await openApp(browser, locale);
    if (shotDir) mkdirSync(shotDir, { recursive: true });
    const shoot = async (name: string, all: boolean) => {
      if (!shotDir || !all) return;
      // Toasts and the page-change animation must be gone before the picture.
      await page.mouse.move(0, 0);
      await page.waitForTimeout(450);
      // A whole-page picture, except when a dialog or the fixed tab bar would land mid-picture.
      const fullPage = !name.includes('me-entry') && await page.locator('dialog[open]').count() === 0;
      await page.screenshot({ path: path.join(shotDir, `${locale}-${name}.png`), fullPage });
    };

    // The Me page entry, beside Player Center.
    await page.goto(app.origin);
    await page.getByRole('button', { name: meTab[locale], exact: true }).first().click();
    const entryRow = page.getByRole('button', { name: m['agency.center'], exact: true });
    await expect(entryRow).toBeVisible();
    expect((await entryRow.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await shoot('00-me-entry', locale === 'en');

    for (const scene of scenes) {
      await test.step(scene.name, async () => {
        const fresh = scene.state();
        Object.assign(mock.state, {
          entry: emptyEntry(), search: [], myApplications: [], myInvitations: [], joinRequests: [], playerApplications: [], leaveRequests: [], sentInvitations: [],
          members: memberList.slice(), pageSize: 50, playerDetails: { A17: playerApplicationDetail() }, ...fresh,
        });
        await enter();
        if (scene.open) await scene.open(page, m);
        await expect(scene.ready(page, m)).toBeVisible();
        await audit(page, `${locale} ${scene.name}`);
        // AGENCY_SCREENSHOTS_ALL=1 also photographs every scene in Arabic and Turkish.
        await shoot(scene.name, locale === 'en' || Boolean(scene.key) || process.env.AGENCY_SCREENSHOTS_ALL === '1');
      });
    }

    // The failed-load page, last: it needs the stand-in to answer 404 like a server without the routes.
    mock.fail('GET', /\/api\/agencies\/me$/, 404, { error: { code: 'NOT_FOUND', message: 'Not found' } }, 2);
    await enter();
    await expect(page.locator('[data-agency-page]').getByRole('alert')).toContainText(m['agency.loadFailed']);
    await audit(page, `${locale} load failed`);
    await shoot('30-load-failed', locale === 'en');
    await page.context().close();
  });
}
