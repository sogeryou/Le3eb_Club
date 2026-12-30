import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { messages } from '../../client/i18n/messages';
import type { Locale } from '../../client/i18n/locale';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { sampleCoverPng } from '../helpers/agencyMock';
import { isolatedApp } from '../helpers/isolatedApp';
import { sampleVoice } from '../helpers/voiceFixture';

/**
 * The voice greeting end to end against a disposable server, with real taps and a real (fake-device)
 * microphone: a player records a greeting on the game form, listens, records again, removes it and
 * picks a file; the platform listens on the review page and approves; a buyer plays it from the
 * home list, the game list and the profile. Only one clip plays at a time, the play key never opens
 * the profile, playback stops on leaving the page, and a failed load is shown and can be retried.
 *
 * Set VOICE_SCREENSHOTS=<dir> to also write 390×844 phone screenshots (English and Arabic) and the
 * admin page. They are for local review and are not committed.
 */
const shotDir = process.env.VOICE_SCREENSHOTS ? path.resolve(process.env.VOICE_SCREENSHOTS) : null;
let app: Awaited<ReturnType<typeof isolatedApp>>;

// A generated tone stands in for the microphone. The bundled full Chromium is used here, not the
// headless shell: the shell has no media capture, and only the full build answers a permission
// that was not granted with a real refusal.
test.use({ channel: 'chromium', launchOptions: { args: ['--use-fake-device-for-media-stream'] } });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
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

/** Gives an approved game a greeting through the same routes the pages use. */
async function approvedGreeting(request: APIRequestContext, token: string, adminToken: string, gameId: string, seconds: number) {
  const policy = await api(request, 'GET', `/api/player/games/${gameId}/policy`, token);
  const required = Object.fromEntries(policy.fields.filter((f: { required: boolean }) => f.required).map((f: { field: string; options: string[] }) => [f.field, f.options[0]]));
  const row = await api(request, 'POST', '/api/player/applications', token, {
    type: 'EDIT_GAME_PROFILE', gameId, rulesAccepted: true, rulesVersion: 'v1', policyVersion: policy.policyVersion,
    gameDetails: { ...required, introduction: 'Friendly and patient teammate.', screenshotKeys: [await putFile(request, token, 'player_game_screenshot', 'image/png', sampleCoverPng)] },
    presentation: { coverIntro: 'Evening sessions', coverImageKey: await putFile(request, token, 'player_cover', 'image/png', sampleCoverPng),
      voiceGreeting: { durationSec: seconds, audioKey: await putFile(request, token, 'player_voice', 'audio/wav', sampleVoice(seconds)) } },
  });
  await api(request, 'POST', `/api/player/applications/${row.applicationId}/decision`, adminToken, { action: 'APPROVE', expectedVersion: row.version });
}

async function phone(browser: Browser, token: string, locale: Locale, microphone: boolean) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Riyadh', permissions: microphone ? ['microphone'] : [] });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(({ value, key, locale }) => {
    localStorage.setItem(key, value);
    localStorage.setItem('le3eb_locale', locale);
  }, { value: token, key: BUSINESS_TOKEN_KEY, locale });
  const shoot = async (name: string, top = true) => {
    if (!shotDir) return;
    mkdirSync(shotDir, { recursive: true });
    if (top) await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shotDir, `${locale}-${name}.png`), fullPage: top });
  };
  return { page, context, shoot };
}

async function openPubgEdit(page: Page, locale: Locale) {
  const m = messages[locale];
  await page.goto(app.origin);
  await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
  await page.getByRole('button', { name: /Player Center|مركز اللاعب/ }).first().click();
  await page.getByRole('button', { name: /Game Services|خدمات الألعاب|Oyun Hizmetleri/ }).first().click();
  await page.locator('[data-player-game="pubg"]').getByRole('button', { name: m['player.games.edit'] }).click();
  const form = page.locator('[data-player-apply="pubg"]');
  await expect(form.locator('[data-voice-field]')).toBeVisible();
  return form;
}

let fcSeeded = false;

const state = (locator: ReturnType<Page['locator']>, value: string, timeout = 15_000) => expect(locator).toHaveAttribute('data-voice-state', value, { timeout });

test('a player records a greeting, the platform listens and approves, a buyer plays it', async ({ browser, request }) => {
  test.setTimeout(300_000);
  const [playerToken, otherPlayerToken, adminToken, buyerToken] = await Promise.all(['pubg', 'fc', 'admin', 'buyer1'].map(name => signIn(request, name)));
  const m = messages.en;
  // A second companion already has an approved greeting, so "only one at a time" can be seen.
  await approvedGreeting(request, otherPlayerToken, adminToken, 'fc', 20);
  fcSeeded = true;

  // The player: edit the PUBG profile and record.
  const player = await phone(browser, playerToken, 'en', true);
  const form = await openPubgEdit(player.page, 'en');
  const field = form.locator('[data-voice-field]');
  await field.scrollIntoViewIfNeeded();
  await expect(field).toContainText(m['voice.title']);
  await expect(field.locator('[data-voice-clip]')).toHaveCount(0);
  await player.shoot('01-form-voice-empty', false);

  // Stopped too early: said so, nothing kept.
  await field.getByRole('button', { name: m['voice.record'] }).click();
  await expect(field.locator('[data-voice-recording]')).toBeVisible();
  await player.page.waitForTimeout(1500);
  await player.shoot('02-form-voice-recording', false);
  await field.getByRole('button', { name: m['voice.stop'] }).click();
  await expect(field.getByRole('alert')).toContainText('at least 5 seconds');
  await expect(field.locator('[data-voice-clip]')).toHaveCount(0);

  // A proper take: recorded, converted, uploaded, and it plays.
  await field.getByRole('button', { name: m['voice.record'] }).click();
  await expect(field.locator('[data-voice-recording]')).toBeVisible();
  await player.page.waitForTimeout(5600);
  await field.getByRole('button', { name: m['voice.stop'] }).click();
  const clip = field.locator('[data-voice-clip]');
  await state(clip, 'idle');
  await expect(clip).toContainText('0:05');
  await player.shoot('03-form-voice-recorded', false);
  await clip.getByRole('button').click();
  await state(clip, 'playing');
  await clip.getByRole('button').click();
  await state(clip, 'idle');

  // Record again replaces it; Remove clears it; a picked file works the same way.
  await field.getByRole('button', { name: m['voice.rerecord'] }).click();
  await player.page.waitForTimeout(6600);
  await field.getByRole('button', { name: m['voice.stop'] }).click();
  await expect(clip).toContainText('0:06');
  await field.getByRole('button', { name: m['voice.remove'] }).click();
  await expect(field.locator('[data-voice-clip]')).toHaveCount(0);
  await expect(field).toContainText(m['voice.removed']);
  await field.locator('[data-voice-file]').setInputFiles({ name: 'not-audio.wav', mimeType: 'audio/wav', buffer: sampleCoverPng });
  await expect(field.getByRole('alert')).toContainText(m['voice.error.unreadable']);
  await field.locator('[data-voice-file]').setInputFiles({ name: 'long.wav', mimeType: 'audio/wav', buffer: sampleVoice(31, 16000) });
  await expect(field.getByRole('alert')).toContainText('at most 30 seconds');
  await field.locator('[data-voice-file]').setInputFiles({ name: 'greeting.wav', mimeType: 'audio/wav', buffer: sampleVoice(7, 44100) });
  await state(clip, 'idle');
  await expect(clip).toContainText('0:07');

  // The rest of the form, then submit.
  for (const select of await form.locator('select').all()) {
    if (await select.inputValue()) continue;
    await select.selectOption((await select.locator('option').nth(1).getAttribute('value'))!);
  }
  await form.getByLabel(m['player.apply.intro']).fill('Calm PUBG squad player, good comms and steady rotations.');
  await form.getByLabel(m['player.apply.addScreenshot']).setInputFiles({ name: 'rank.png', mimeType: 'image/png', buffer: sampleCoverPng });
  await expect(form.locator('[data-player-screenshots] img')).toHaveCount(1);
  await form.getByLabel(m['player.apply.coverImage']).setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: sampleCoverPng });
  await form.getByLabel(m['player.apply.coverIntro']).fill('Squad up tonight');
  await form.getByLabel(m['player.apply.rules']).check();
  await form.getByRole('button', { name: m['player.apply.submit'] }).click();
  await expect(player.page.locator('[data-player-game="pubg"]')).toContainText(m['player.games.editPending']);
  await player.context.close();

  // A buyer before approval: the pending greeting cannot be played anywhere. The keys themselves are the ones the screens always had.
  const buyer = await phone(browser, buyerToken, 'en', false);
  const home = buyer.page;
  await home.goto(app.origin);
  const pubgRow = home.locator('[data-companion-row="local_cp_pubg"]');
  const fcRow = home.locator('[data-companion-row="local_cp_fc"]');
  const ffRow = home.locator('[data-companion-row="local_cp_freefire"]');
  await expect(pubgRow).toBeVisible();
  await expect(pubgRow.locator('[data-voice-key]')).toHaveAttribute('data-voice-key', 'none');
  await expect(fcRow.locator('[data-voice-key]')).toHaveAttribute('data-voice-key', 'ready');
  await expect(ffRow.locator('[data-voice-key]')).toHaveAttribute('data-voice-key', 'none');
  // Without a recording the key answers as it did before, and does not open the profile.
  await ffRow.locator('[data-voice-key]').click();
  await expect(home.getByText('This feature is not available yet. No changes were saved.')).toBeVisible();
  await expect(home.locator('[data-service-cards]')).toHaveCount(0);

  // The platform: listen on the review page, then approve.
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
  await admin.locator('[data-admin-player-applications] [data-player-app]').filter({ hasText: 'PUBG' }).first().click();
  const detail = admin.locator('[data-admin-player-detail]');
  const reviewClip = detail.locator('[data-admin-player-voice] [data-voice-clip]');
  await state(reviewClip, 'idle');
  await expect(reviewClip).toContainText('0:07');
  await reviewClip.getByRole('button').click();
  await state(reviewClip, 'playing');
  if (shotDir) { mkdirSync(shotDir, { recursive: true }); await admin.screenshot({ path: path.join(shotDir, 'admin-01-review-voice.png'), fullPage: true }); }
  await detail.locator('[data-admin-approve]').click();
  await detail.getByRole('button', { name: m['admin.playerApps.confirm'] }).click();
  await expect(detail).toContainText(m['admin.playerApps.approved']);
  await adminContext.close();

  // The buyer again: the key is there, it plays for real, and it does not open the profile.
  const audioRequests: string[] = [];
  home.on('response', response => { if (response.url().includes('/api/player/voice/')) audioRequests.push(`${response.status()} ${response.headers()['content-type']}`); });
  await home.reload();
  const pubgKey = pubgRow.locator('[data-voice-key]');
  const fcKey = fcRow.locator('[data-voice-key]');
  await expect(pubgKey).toHaveAttribute('data-voice-key', 'ready');
  await state(pubgKey, 'idle');
  await buyer.shoot('04-home-voice-keys');
  await pubgKey.click();
  await state(pubgKey, 'playing');
  await expect(pubgRow).toBeVisible();
  await expect(home.locator('[data-service-cards]')).toHaveCount(0);
  expect(audioRequests.some(line => /^20[06] audio\/wav/.test(line)), audioRequests.join(' | ')).toBe(true);
  await buyer.shoot('05-home-voice-playing');

  // A second clip takes over; the first one stops.
  await fcKey.click();
  await state(fcKey, 'playing');
  await state(pubgKey, 'idle');
  // Tapping the playing key stops it.
  await fcKey.click();
  await state(fcKey, 'idle');

  // The 7-second clip plays to its end by itself.
  await pubgKey.click();
  await state(pubgKey, 'playing');
  await state(pubgKey, 'idle', 20_000);

  // A load that fails is said in the usual toast, and a second tap retries it.
  await home.route('**/api/player/voice/**', route => route.abort());
  await pubgKey.click();
  await state(pubgKey, 'error');
  await expect(home.getByText(m['voice.failed'])).toBeVisible();
  await buyer.shoot('06-home-voice-failed');
  await home.unroute('**/api/player/voice/**');
  await pubgKey.click();
  await state(pubgKey, 'playing');

  // Tapping the row (not the key) opens the profile, and the greeting stops with the page.
  await pubgRow.locator('h4').click();
  const cards = home.locator('[data-service-cards]');
  await expect(cards).toBeVisible();
  const cardKey = cards.locator('[data-voice-key="ready"]').first();
  await state(cardKey, 'idle');
  await cardKey.click();
  await state(cardKey, 'playing');
  await buyer.shoot('07-profile-voice-playing');
  await home.getByRole('button', { name: 'Back' }).first().click();
  await expect(pubgRow).toBeVisible();
  await state(pubgKey, 'idle');

  // The game page lists the same companion with the greeting of that game.
  await home.getByRole('img', { name: 'PUBG Mobile' }).first().click({ position: { x: 20, y: 20 }, force: true });
  const gameRow = home.locator('[data-companion-row="local_cp_pubg"]');
  const gameKey = gameRow.locator('[data-voice-key]');
  await state(gameKey, 'idle');
  await gameKey.click();
  await state(gameKey, 'playing');
  await expect(home.locator('[data-service-cards]')).toHaveCount(0);
  await buyer.shoot('08-game-voice-playing');
  await buyer.context.close();
});

test('without microphone access the form says so and a file can still be chosen; Arabic runs right to left', async ({ browser, request }) => {
  test.setTimeout(180_000);
  const token = await signIn(request, 'freefire');
  const denied = await phone(browser, token, 'ar', false);
  const m = messages.ar;
  await denied.page.goto(app.origin);
  await denied.page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
  await denied.page.getByRole('button', { name: /Player Center|مركز اللاعب/ }).first().click();
  await denied.page.getByRole('button', { name: /Game Services|خدمات الألعاب/ }).first().click();
  await denied.page.locator('[data-player-game="freefire"]').getByRole('button', { name: m['player.games.edit'] }).click();
  await expect(denied.page.locator('html')).toHaveAttribute('dir', 'rtl');
  const field = denied.page.locator('[data-voice-field]');
  await field.scrollIntoViewIfNeeded();
  await field.getByRole('button', { name: m['voice.record'] }).click();
  await expect(field.locator('[data-voice-mic="denied"]')).toHaveText(m['voice.micDenied']);
  await expect(field.locator('[data-voice-file]')).toBeEnabled();
  await denied.shoot('01-form-voice-mic-denied', false);
  await field.locator('[data-voice-file]').setInputFiles({ name: 'greeting.wav', mimeType: 'audio/wav', buffer: sampleVoice(9) });
  const clip = field.locator('[data-voice-clip]');
  await state(clip, 'idle');
  // With a greeting in place the microphone note is gone; removing the greeting brings it back.
  await expect(field.locator('[data-voice-mic]')).toHaveCount(0);
  await clip.getByRole('button').click();
  await state(clip, 'playing');
  await denied.shoot('02-form-voice-file-playing', false);
  await field.getByRole('button', { name: m['voice.remove'] }).click();
  await expect(field.locator('[data-voice-mic="denied"]')).toBeVisible();
  await denied.context.close();

  // The same form in Turkish.
  const tr = await phone(browser, token, 'tr', false);
  const t = messages.tr;
  await tr.page.goto(app.origin);
  await tr.page.getByRole('button', { name: t['nav.me'], exact: true }).first().click();
  await tr.page.getByRole('button', { name: /Player Center|Oyuncu Merkezi/ }).first().click();
  await tr.page.getByRole('button', { name: /Game Services|Oyun Hizmetleri/ }).first().click();
  await tr.page.locator('[data-player-game="freefire"]').getByRole('button', { name: t['player.games.edit'] }).click();
  const trField = tr.page.locator('[data-voice-field]');
  await trField.scrollIntoViewIfNeeded();
  await expect(trField).toContainText(t['voice.title']);
  await expect(trField.getByRole('button', { name: t['voice.record'] })).toBeVisible();
  await trField.locator('[data-voice-file]').setInputFiles({ name: 'greeting.wav', mimeType: 'audio/wav', buffer: sampleVoice(9) });
  await expect(trField.locator('[data-voice-clip]')).toContainText('0:09');
  await tr.shoot('01-form-voice-recorded', false);
  await tr.context.close();

  // The buyer's home in Arabic: the key sits on the avatar's trailing corner and plays.
  if (!fcSeeded) await approvedGreeting(request, await signIn(request, 'fc'), await signIn(request, 'admin'), 'fc', 20);
  const buyer = await phone(browser, await signIn(request, 'buyer2'), 'ar', false);
  await buyer.page.goto(app.origin);
  await expect(buyer.page.locator('html')).toHaveAttribute('dir', 'rtl');
  const row = buyer.page.locator('[data-companion-row="local_cp_fc"]');
  const key = row.locator('[data-voice-key]');
  await expect(key).toHaveAttribute('data-voice-key', 'ready');
  const [avatar, dot] = await Promise.all([row.locator('img').first().boundingBox(), key.locator('span').first().boundingBox()]);
  // Right to left: the trailing corner of the avatar is its left edge.
  expect(dot!.x + dot!.width / 2).toBeLessThan(avatar!.x + avatar!.width / 2);
  await key.click();
  await state(key, 'playing');
  await buyer.shoot('03-home-voice-playing');
  await buyer.context.close();
});
