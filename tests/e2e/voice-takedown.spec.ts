import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { ROLE_TEMPLATES } from '../../backend/domain/types';
import { messages } from '../../client/i18n/messages';
import type { Locale } from '../../client/i18n/locale';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { ticketCopy } from '../../shared/ticketCopy';
import { sampleCoverPng } from '../helpers/agencyMock';
import { isolatedApp } from '../helpers/isolatedApp';
import { sampleVoice } from '../helpers/voiceFixture';

/**
 * Taking down one approved voice greeting, end to end with real clicks against a disposable server:
 * a content admin finds the approved recording, must give a reason, and takes it down; an admin of
 * another role has no way in; the buyer's play key stops working at once and is gone after a
 * refresh on the home list, the game list and the profile; the companion reads the reason in the
 * notification centre (English, Arabic, Turkish) and lands on their games to record again.
 *
 * Set VOICE_SCREENSHOTS=<dir> to also write screenshots. They are for local review and are not committed.
 */
const shotDir = process.env.VOICE_SCREENSHOTS ? path.resolve(process.env.VOICE_SCREENSHOTS) : null;
const reason = 'Background music is too loud';
let app: Awaited<ReturnType<typeof isolatedApp>>;

test.use({ channel: 'chromium' });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
  // An admin of another role, to see that the page is not offered to them.
  await app.restart({}, () => {
    const file = path.join(app.root, 'backend/data/storage.json');
    const state = JSON.parse(readFileSync(file, 'utf8'));
    const model = state.users.find((u: { id: string }) => u.id === 'local_content_admin');
    state.users.push({ ...model, id: 'local_finance_admin', email: 'finance-admin@local.le3eb.invalid', username: '[LOCAL] Finance Admin',
      adminRoleTemplate: 'FINANCE_ADMIN', permissions: [...ROLE_TEMPLATES.FINANCE_ADMIN] });
    writeFileSync(file, JSON.stringify(state));
  });
});
test.afterAll(async () => { await app?.stop(); });

async function signIn(request: APIRequestContext, name: string) {
  const response = await request.post(app.origin + '/api/auth/login', { data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
  const token = (await response.json()).token as string;
  expect(token, name).toBeTruthy();
  return token;
}

async function api(request: APIRequestContext, method: 'GET' | 'POST', url: string, token: string, data?: object) {
  const response = await request.fetch(app.origin + url, {
    method, data, headers: { Authorization: 'Bearer ' + token, ...(method === 'GET' ? {} : { 'Idempotency-Key': randomUUID() }) },
  });
  const body = await response.json().catch(() => null);
  expect(response.status(), method + ' ' + url + ' ' + JSON.stringify(body)).toBeLessThan(300);
  return body;
}

async function putFile(request: APIRequestContext, token: string, purpose: string, mime: string, bytes: Buffer) {
  const signed = await api(request, 'POST', '/api/uploads/signed', token, { purpose, mime });
  const response = await request.put(app.origin + signed.url, { headers: { Authorization: 'Bearer ' + token, 'Content-Type': mime }, data: bytes });
  expect(response.status()).toBe(204);
  return signed.key as string;
}

/** Gives the PUBG companion an approved greeting through the same routes the pages use. */
async function approvedGreeting(request: APIRequestContext, token: string, adminToken: string) {
  const policy = await api(request, 'GET', '/api/player/games/pubg/policy', token);
  const required = Object.fromEntries(policy.fields.filter((f: { required: boolean }) => f.required).map((f: { field: string; options: string[] }) => [f.field, f.options[0]]));
  const row = await api(request, 'POST', '/api/player/applications', token, {
    type: 'EDIT_GAME_PROFILE', gameId: 'pubg', rulesAccepted: true, rulesVersion: 'v1', policyVersion: policy.policyVersion,
    gameDetails: { ...required, introduction: 'Friendly and patient teammate.', screenshotKeys: [await putFile(request, token, 'player_game_screenshot', 'image/png', sampleCoverPng)] },
    presentation: { coverIntro: 'Evening sessions', coverImageKey: await putFile(request, token, 'player_cover', 'image/png', sampleCoverPng),
      voiceGreeting: { durationSec: 8, audioKey: await putFile(request, token, 'player_voice', 'audio/wav', sampleVoice(8)) } },
  });
  await api(request, 'POST', `/api/player/applications/${row.applicationId}/decision`, adminToken, { action: 'APPROVE', expectedVersion: row.version });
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
  await page.goto(app.origin);
  return page;
}

async function adminPage(browser: Browser, token: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.addInitScript(({ token, key, uiKey }) => {
    localStorage.setItem(key, token);
    localStorage.setItem('le3eb_locale', 'en');
    sessionStorage.setItem(uiKey, '1');
  }, { token, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY });
  await page.goto(app.origin + '/admin');
  return page;
}

async function shoot(page: Page, name: string, fullPage = false) {
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shotDir, name + '.png'), animations: 'disabled', fullPage });
}

const messagesTab: Record<Locale, string> = { en: 'Messages', ar: 'الرسائل', tr: 'Mesajlar' };
async function openSystemNotices(page: Page, locale: Locale) {
  await page.getByRole('button', { name: messagesTab[locale], exact: true }).first().click();
  await page.getByRole('button', { name: sourceCopy(locale, 'Notifications') }).first().click();
  await page.getByRole('button', { name: locale === 'ar' ? 'النظام' : sourceCopy(locale, 'System'), exact: true }).first().click();
}

test('a content admin takes an approved greeting down; buyers lose the key and the companion is told why', async ({ browser, request }) => {
  test.setTimeout(420_000);
  const [playerToken, adminToken, contentToken, financeToken, buyerToken] =
    await Promise.all(['pubg', 'admin', 'content-admin', 'finance-admin', 'buyer1'].map(name => signIn(request, name)));
  const m = messages.en;
  await approvedGreeting(request, playerToken, adminToken);

  // The buyer has the home list open, with the play key on the companion's row.
  const home = await phone(browser, buyerToken, 'en');
  const row = home.locator('[data-companion-row="local_cp_pubg"]').first();
  await expect(row.locator('[data-voice-key]')).toBeVisible();
  await shoot(home, 'en-01-home-before');

  // An admin of another role is not offered the page at all.
  const finance = await adminPage(browser, financeToken);
  await expect(finance.getByRole('navigation').getByRole('button', { name: 'Finance Reconciliation' })).toBeVisible();
  await expect(finance.getByRole('button', { name: m['admin.nav.playerApplications'] })).toHaveCount(0);
  await finance.context().close();

  // The content admin: the approved application shows the recording and the takedown button.
  const admin = await adminPage(browser, contentToken);
  await admin.getByRole('button', { name: m['admin.nav.playerApplications'] }).first().click();
  await admin.locator('#player-app-status').selectOption('APPROVED');
  await admin.locator('[data-admin-player-applications] [data-player-app]').filter({ hasText: 'PUBG' }).first().click();
  const detail = admin.locator('[data-admin-player-detail]');
  const voice = detail.locator('[data-admin-player-voice]');
  const clip = voice.locator('[data-voice-clip]');
  await expect(clip).toHaveAttribute('data-voice-state', 'idle');
  await clip.getByRole('button').click();
  await expect(clip).toHaveAttribute('data-voice-state', 'playing', { timeout: 20_000 });
  const takeDown = voice.locator('[data-admin-voice-remove]');
  await expect(takeDown).toHaveText(m['admin.playerApps.voiceRemove']);
  await expect(detail.locator('[data-admin-approve]')).toHaveCount(0);
  await shoot(admin, 'admin-01-button', true);

  // The confirmation asks for a reason and does nothing without one; Cancel closes it.
  await takeDown.click();
  const confirm = voice.locator('[data-admin-voice-remove-confirm]');
  await expect(confirm).toContainText(m['admin.playerApps.voiceRemoveConfirm']);
  await confirm.getByRole('button', { name: m['admin.playerApps.cancel'] }).click();
  await expect(confirm).toHaveCount(0);
  await takeDown.click();
  await confirm.getByRole('button', { name: m['admin.playerApps.voiceRemove'] }).click();
  await expect(confirm.getByRole('alert')).toHaveText(m['admin.playerApps.reasonRequired']);
  await confirm.locator('textarea').fill('   ');
  await confirm.getByRole('button', { name: m['admin.playerApps.voiceRemove'] }).click();
  await expect(confirm.getByRole('alert')).toHaveText(m['admin.playerApps.reasonRequired']);
  await expect(home.locator('[data-companion-row="local_cp_pubg"] [data-voice-key]').first()).toBeVisible();
  await confirm.locator('textarea').fill(reason);
  await shoot(admin, 'admin-02-confirm', true);
  await confirm.getByRole('button', { name: m['admin.playerApps.voiceRemove'] }).click();

  // Done: said so, the recording and the button are gone, the application itself is unchanged.
  await expect(detail).toContainText(m['admin.playerApps.voiceRemoved']);
  await expect(voice).toContainText(m['voice.reviewNone']);
  await expect(takeDown).toHaveCount(0);
  await expect(clip).toHaveCount(0);
  await expect(detail).toContainText(m['admin.playerApps.status.APPROVED']);
  await shoot(admin, 'admin-03-done', true);
  await admin.context().close();

  // The buyer's page was open the whole time: the old key no longer plays anything.
  const audio: number[] = [];
  home.on('response', response => { if (response.url().includes('/api/player/voice/')) audio.push(response.status()); });
  await row.locator('[data-voice-key]').click();
  await expect(home.getByText(m['voice.failed'])).toBeVisible();
  expect(audio.length).toBeGreaterThan(0);
  expect(audio.every(status => status === 404)).toBe(true);
  // After a refresh the key is gone from the home list, the profile and the game list; the companion is still there to book.
  await home.reload();
  await expect(row).toBeVisible();
  await expect(row.locator('[data-voice-key]')).toHaveCount(0);
  await shoot(home, 'en-02-home-after');
  await row.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true }).click();
  const cards = home.locator('[data-service-cards]');
  await expect(cards).toBeVisible();
  await expect(home.locator('[data-voice-key]')).toHaveCount(0);
  await home.getByRole('button', { name: 'Back' }).first().click();
  await home.getByRole('img', { name: 'PUBG Mobile' }).first().click({ position: { x: 20, y: 20 }, force: true });
  const gameRow = home.locator('[data-companion-row="local_cp_pubg"]');
  await expect(gameRow.first()).toBeVisible();
  await expect(gameRow.locator('[data-voice-key]')).toHaveCount(0);
  await home.context().close();

  // The companion: one notice with the game and the reason, in each language.
  for (const locale of ['en', 'ar', 'tr'] as const) {
    const page = await phone(browser, playerToken, locale);
    await openSystemNotices(page, locale);
    const notice = page.getByRole('button').filter({ hasText: ticketCopy[locale].systemNotificationTitles.PLAYER_VOICE_REMOVED });
    await expect(notice).toHaveCount(1);
    await expect(notice).toContainText('PUBG Mobile · ' + reason);
    if (locale === 'ar') await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await shoot(page, locale + '-03-notice');
    if (locale === 'en') {
      // It opens their games, where the PUBG profile can be edited and a new greeting recorded for review.
      await notice.click();
      await page.locator('[data-player-game="pubg"]').getByRole('button', { name: m['player.games.edit'] }).click();
      const field = page.locator('[data-player-apply="pubg"] [data-voice-field]');
      await expect(field).toBeVisible();
      await expect(field.locator('[data-voice-clip]')).toHaveCount(0);
      await expect(field.getByRole('button', { name: m['voice.record'] })).toBeVisible();
      await field.scrollIntoViewIfNeeded();
      await shoot(page, 'en-04-record-again');
    }
    await page.context().close();
  }
});
