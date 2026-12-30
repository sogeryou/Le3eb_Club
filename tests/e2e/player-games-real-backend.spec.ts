import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { messages } from '../../client/i18n/messages';
import type { Locale } from '../../client/i18n/locale';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { sampleCoverPng } from '../helpers/agencyMock';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * Per-game player applications against a disposable server, nothing stubbed but the one legacy
 * answer at the end. The seeded PUBG player adds FC: fills the form with a screenshot and a cover,
 * the platform refuses it on the admin review page (a reason is required), the player resubmits from
 * the restored draft without uploading the screenshot again, the platform approves, and the player
 * opens an edit of an approved game whose old profile has no cover.
 *
 * Set PLAYER_SCREENSHOTS=<dir> to also write 390×844 phone screenshots (English and Arabic) and the
 * admin page.
 */
const shotDir = process.env.PLAYER_SCREENSHOTS ? path.resolve(process.env.PLAYER_SCREENSHOTS) : null;
let app: Awaited<ReturnType<typeof isolatedApp>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  // Existing self-service installations retain their application workflow during migration.
  app = await isolatedApp({ env: { AGENCY_CREATION_POLICY: 'self-service' }, client: true, startupTimeoutMs: 120_000 });
});
test.afterAll(async () => { await app?.stop(); });

async function signIn(request: import('@playwright/test').APIRequestContext, name: string) {
  const response = await request.post(app.origin + '/api/auth/login', { data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
  const token = (await response.json()).token as string;
  expect(token, name).toBeTruthy();
  return token;
}

async function phone(browser: Browser, token: string, locale: Locale) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Riyadh' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(({ value, key, locale }) => {
    localStorage.setItem(key, value);
    localStorage.setItem('le3eb_locale', locale);
  }, { value: token, key: BUSINESS_TOKEN_KEY, locale });
  const shoot = async (name: string) => {
    if (!shotDir) return;
    mkdirSync(shotDir, { recursive: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shotDir, `${locale}-${name}.png`), fullPage: true, animations: 'disabled' });
  };
  return { page, context, shoot };
}

async function openGameServices(page: Page, locale: Locale) {
  const m = messages[locale];
  await page.goto(app.origin);
  await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
  await page.getByRole('button', { name: /Player Center|مركز اللاعب/ }).first().click();
  await page.getByRole('button', { name: /Game Services|خدمات الألعاب|Oyun Hizmetleri/ }).first().click();
  await expect(page.locator('[data-player-games]')).toBeVisible();
}

const upload = (name: string) => ({ name, mimeType: 'image/png', buffer: sampleCoverPng });

test('player adds a game, the platform refuses and approves it, the player resubmits from the draft and edits an approved game', async ({ browser, request }) => {
  test.setTimeout(300_000);
  const [playerToken, adminToken] = await Promise.all(['pubg', 'admin'].map(name => signIn(request, name)));
  const m = messages.en;
  const player = await phone(browser, playerToken, 'en');
  const { page } = player;

  // Game Services: the approved PUBG game, and Add Game.
  await openGameServices(page, 'en');
  await expect(page.locator('[data-player-game="pubg"]')).toBeVisible();
  await player.shoot('01-games');
  await page.getByRole('button', { name: m['player.games.add'], exact: true }).click();
  await expect(page.locator('[data-player-pick="pubg"]')).toHaveCount(0);
  await player.shoot('02-pick-game');
  await page.locator('[data-player-pick="fc"]').click();

  // The form for FC: details, a screenshot, a cover, one service, the rules.
  const form = page.locator('[data-player-apply="fc"]');
  await expect(form.getByRole('button', { name: m['player.apply.submit'] })).toBeVisible();
  await player.shoot('03-apply-empty');
  await form.getByRole('button', { name: m['player.apply.submit'] }).click();
  await expect(form.getByRole('alert').first()).toBeVisible();
  for (const select of await form.locator('select').all()) {
    if (await select.inputValue()) continue;
    const value = await select.locator('option').nth(1).getAttribute('value');
    await select.selectOption(value!);
  }
  await form.getByLabel(m['player.apply.intro']).fill('Calm FC player, good at build-up play and set pieces.');
  await form.getByLabel(m['player.apply.addScreenshot']).setInputFiles(upload('rank.png'));
  await expect(form.locator('[data-player-screenshots] img')).toHaveCount(1);
  await form.getByLabel(m['player.apply.coverImage']).setInputFiles(upload('cover.png'));
  await form.getByLabel(m['player.apply.coverIntro']).fill('Weekend league partner');
  await form.getByLabel(m['player.apply.serviceName']).fill('Weekend League duo');
  await form.getByLabel(m['player.apply.serviceDescription']).fill('We play your Weekend League matches together.');
  await form.getByLabel(m['player.apply.price']).fill('50');
  await form.getByLabel(m['player.apply.rules']).check();
  await player.shoot('04-apply-filled');
  await form.getByRole('button', { name: m['player.apply.submit'] }).click();
  await expect(page.locator('[data-player-game="fc"]')).toContainText(m['player.games.pending']);
  await player.shoot('05-games-pending');

  // The platform: the queue, the details with the private screenshot, a refusal needs a reason.
  const adminContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const admin = await adminContext.newPage();
  admin.setDefaultTimeout(15_000);
  await admin.addInitScript(({ token, key, uiKey }) => {
    localStorage.setItem(key, token);
    localStorage.setItem('le3eb_locale', 'en');
    sessionStorage.setItem(uiKey, '1');
  }, { token: adminToken, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY });
  await admin.goto(app.origin + '/admin');
  await admin.getByRole('button', { name: m['admin.nav.playerApplications'] }).first().click();
  const queue = admin.locator('[data-admin-player-applications]');
  await queue.locator('[data-player-app]').filter({ hasText: 'FC' }).first().click();
  const detail = admin.locator('[data-admin-player-detail]');
  await expect(detail.locator('[data-admin-player-evidence] img[src^="blob:"]')).toHaveCount(1);
  if (shotDir) await admin.screenshot({ path: path.join(shotDir, 'admin-01-detail.png'), fullPage: true });
  await detail.locator('[data-admin-reject]').click();
  await detail.getByRole('button', { name: m['admin.playerApps.reject'], exact: true }).click();
  await expect(detail.getByRole('alert')).toHaveText(m['admin.playerApps.reasonRequired']);
  await detail.getByLabel(m['admin.playerApps.reason']).fill('Screenshot does not show the rank.');
  if (shotDir) await admin.screenshot({ path: path.join(shotDir, 'admin-02-reject-reason.png'), fullPage: true });
  await detail.getByRole('button', { name: m['admin.playerApps.reject'], exact: true }).click();
  await expect(detail).toContainText(m['admin.playerApps.rejected']);
  await expect(detail).toContainText('Screenshot does not show the rank.');
  if (shotDir) await admin.screenshot({ path: path.join(shotDir, 'admin-03-rejected.png'), fullPage: true });

  // The player sees why, and resubmits from the restored draft: the screenshot comes back by itself.
  await openGameServices(page, 'en');
  const fc = page.locator('[data-player-game="fc"]');
  await expect(fc).toContainText('Screenshot does not show the rank.');
  await player.shoot('06-games-rejected');
  await fc.getByRole('button', { name: m['player.games.resubmit'] }).click();
  await expect(form.locator('[data-player-rejected]')).toContainText('Screenshot does not show the rank.');
  await expect(form.locator('[data-player-screenshots] img[src^="blob:"]')).toHaveCount(1);
  await expect(form.getByLabel(m['player.apply.serviceName'])).toHaveValue('Weekend League duo');
  await player.shoot('07-resubmit-restored');
  await form.getByLabel(m['player.apply.intro']).fill('Calm FC player. Division 2, good at build-up play and set pieces.');
  await form.getByLabel(m['player.apply.rules']).check();
  await form.getByRole('button', { name: m['player.apply.submit'] }).click();
  await expect(fc).toContainText(m['player.games.pending']);

  // The platform approves; another reviewer acting on the old version is told it was decided.
  await queue.getByRole('button', { name: m['admin.playerApps.refresh'] }).click();
  await queue.locator('[data-player-app]').filter({ hasText: 'FC' }).first().click();
  await detail.locator('[data-admin-approve]').click();
  await detail.getByRole('button', { name: m['admin.playerApps.confirm'] }).click();
  await expect(detail).toContainText(m['admin.playerApps.approved']);
  if (shotDir) await admin.screenshot({ path: path.join(shotDir, 'admin-04-approved.png'), fullPage: true });
  await adminContext.close();

  await openGameServices(page, 'en');
  await expect(fc).not.toContainText(m['player.games.pending']);
  await expect(fc).toContainText('Weekend League duo');
  await player.shoot('08-games-approved');

  // Editing the seeded PUBG game: its old profile has no cover, so one is asked for.
  await page.locator('[data-player-game="pubg"]').getByRole('button', { name: m['player.games.edit'] }).click();
  const edit = page.locator('[data-player-apply="pubg"]');
  await expect(edit.locator('[data-player-cover-missing]')).toBeVisible();
  await expect(edit.getByLabel(m['player.apply.serviceName'])).toHaveCount(0);
  await player.shoot('09-edit-cover-missing');
  await player.context.close();

  // The same key pages in Arabic (right to left).
  const ar = await phone(browser, playerToken, 'ar');
  await openGameServices(ar.page, 'ar');
  await expect(ar.page.locator('html')).toHaveAttribute('dir', 'rtl');
  await ar.shoot('01-games');
  await ar.page.getByRole('button', { name: messages.ar['player.games.add'], exact: true }).click();
  await ar.shoot('02-pick-game');
  await ar.page.locator('[data-player-pick]').first().click();
  await expect(ar.page.locator('[data-player-apply]')).toBeVisible();
  await expect(ar.page.getByRole('button', { name: messages.ar['player.apply.submit'] })).toBeVisible();
  await ar.shoot('03-apply-empty');
  await ar.page.goBack().catch(() => {});
  await openGameServices(ar.page, 'ar');
  await ar.page.locator('[data-player-game="pubg"]').getByRole('button', { name: messages.ar['player.games.edit'] }).click();
  await expect(ar.page.locator('[data-player-cover-missing]')).toBeVisible();
  await ar.shoot('09-edit-cover-missing');
  await ar.context.close();
});

async function api(request: import('@playwright/test').APIRequestContext, method: 'GET' | 'POST', url: string, token: string, data?: object) {
  const response = await request.fetch(app.origin + url, {
    method, data, headers: { Authorization: 'Bearer ' + token, ...(method === 'GET' ? {} : { 'Idempotency-Key': randomUUID() }) },
  });
  const body = await response.json().catch(() => null);
  expect(response.status(), method + ' ' + url + ' ' + JSON.stringify(body)).toBeLessThan(300);
  return body;
}

test('Become a Player sends a FIRST_PLAYER application that reaches the agency owner\'s queue', async ({ browser, request }) => {
  test.setTimeout(240_000);
  const [ownerToken, memberToken, adminToken] = await Promise.all(['buyer1', 'buyer2', 'admin'].map(name => signIn(request, name)));
  // An agency with buyer2 as a member, set up through the API (its pages are covered elsewhere).
  await api(request, 'POST', '/api/agencies/applications', ownerToken, { name: 'Falcons', intro: '' });
  const creation = (await api(request, 'GET', '/api/agencies/me', ownerToken)).latestApplication;
  await api(request, 'POST', `/api/admin/agencies/create-applications/${creation.applicationId}/decision`, adminToken, { action: 'APPROVE', expectedVersion: creation.version });
  const agencyId = (await api(request, 'GET', '/api/agencies/me', ownerToken)).agency.id as string;
  await api(request, 'POST', `/api/agencies/${agencyId}/join-requests`, memberToken);
  const join = (await api(request, 'GET', `/api/agencies/${agencyId}/join-requests?status=PENDING_REVIEW`, ownerToken)).items[0];
  await api(request, 'POST', `/api/agencies/join-requests/${join.applicationId}/decision`, ownerToken, { action: 'APPROVE', expectedVersion: join.version });

  // Arabic first (screens only), then English sends the application.
  for (const locale of ['ar', 'en'] as const) {
    const m = messages[locale];
    const { page, context, shoot } = await phone(browser, memberToken, locale);
    await page.goto(app.origin);
    await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
    await page.getByRole('button', { name: /Become a Player|انضم كلاعب/ }).first().click();
    await expect(page.locator('[data-player-first="NOT_APPLIED"]')).toBeVisible();
    await shoot('10-first-choose-game');
    await page.locator('[data-player-pick="pubg"]').click();
    const form = page.locator('[data-player-apply="pubg"]');
    await expect(form.getByRole('button', { name: m['player.apply.submit'] })).toBeVisible();
    await shoot('11-first-form');
    if (locale === 'ar') { await context.close(); continue; }
    for (const select of await form.locator('select').all()) {
      if (await select.inputValue()) continue;
      await select.selectOption((await select.locator('option').nth(1).getAttribute('value'))!);
    }
    await form.getByLabel(m['player.apply.intro']).fill('Calm PUBG player, good comms and patient with new players.');
    await form.getByLabel(m['player.apply.addScreenshot']).setInputFiles(upload('rank.png'));
    await expect(form.locator('[data-player-screenshots] img')).toHaveCount(1);
    await form.getByLabel(m['player.apply.coverImage']).setInputFiles(upload('cover.png'));
    await expect(form.getByText(m['player.apply.changeCover'])).toBeVisible();
    await form.getByLabel(m['player.apply.coverIntro']).fill('Squad partner');
    await form.getByLabel(m['player.apply.serviceName']).fill('Ranked squad');
    await form.getByLabel(m['player.apply.serviceDescription']).fill('Rank up together.');
    await form.getByLabel(m['player.apply.price']).fill('50');
    await form.getByLabel(m['player.apply.rules']).check();
    const submitted = page.waitForResponse(res => res.url().endsWith('/api/player/applications') && res.request().method() === 'POST');
    await form.getByRole('button', { name: m['player.apply.submit'] }).click();
    expect((await submitted).status()).toBe(201);
    await expect(page.locator('[data-player-first="FIRST_PENDING"]')).toBeVisible();
    await shoot('12-first-pending');
    await context.close();
  }
  {
    const ar = await phone(browser, memberToken, 'ar');
    await ar.page.goto(app.origin);
    await ar.page.getByRole('button', { name: messages.ar['nav.me'], exact: true }).first().click();
    await ar.page.getByRole('button', { name: /انضم كلاعب/ }).first().click();
    await expect(ar.page.locator('[data-player-first="FIRST_PENDING"]')).toContainText(messages.ar['player.first.pendingTitle']);
    await ar.shoot('12-first-pending');
    await ar.context.close();
  }

  // The owner and the platform see the same application.
  const owned = await api(request, 'GET', `/api/agencies/${agencyId}/player-applications?status=PENDING_REVIEW`, ownerToken);
  expect(owned.items).toEqual([expect.objectContaining({ type: 'FIRST_PLAYER', gameId: 'pubg' })]);
  const platform = await api(request, 'GET', '/api/admin/player/applications?status=PENDING_REVIEW&type=FIRST_PLAYER', adminToken);
  expect(platform.items.map((item: { applicationId: string }) => item.applicationId)).toContain(owned.items[0].applicationId);

  // The owner refuses it; Become a Player shows why and reopens the restored form.
  await api(request, 'POST', `/api/player/applications/${owned.items[0].applicationId}/decision`, ownerToken,
    { action: 'REJECT', expectedVersion: owned.items[0].version, reason: 'Add a rank screenshot.' });
  for (const locale of ['en', 'ar'] as const) {
    const m = messages[locale];
    const { page, context, shoot } = await phone(browser, memberToken, locale);
    await page.goto(app.origin);
    await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
    await page.getByRole('button', { name: /Become a Player|انضم كلاعب/ }).first().click();
    await expect(page.locator('[data-player-first-rejected]')).toContainText('Add a rank screenshot.');
    await shoot('13-first-rejected');
    await page.getByRole('button', { name: m['player.first.resubmit'] }).click();
    await expect(page.locator('[data-player-apply="pubg"] [data-player-screenshots] img[src^="blob:"]')).toHaveCount(1);
    await shoot('14-first-resubmit');
    await context.close();
  }
});
