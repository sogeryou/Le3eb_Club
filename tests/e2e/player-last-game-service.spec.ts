import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext } from '@playwright/test';
import type { PlayerGameSummary } from '../../shared/playerApplications';
import { messages } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * Deleting the last service of one game while another game still has services takes that game off
 * the buyer side, so the confirmation says so before anything is deleted.
 *
 * Set LAST_SERVICE_SCREENSHOTS=<dir> to write 390×844 phone screenshots in English and Arabic.
 */
const shotDir = process.env.LAST_SERVICE_SCREENSHOTS ? path.resolve(process.env.LAST_SERVICE_SCREENSHOTS) : null;
// A real 4×6 PNG so the cover renders in screenshots.
const SAMPLE_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAGCAIAAABrW6giAAAAEElEQVR4nGOoifkPRwyUcgCueCwpkvChNAAAAABJRU5ErkJggg==', 'base64');
let app: Awaited<ReturnType<typeof isolatedApp>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
});
test.afterAll(async () => { await app?.stop(); });

async function api(request: APIRequestContext, method: string, url: string, token?: string, data?: unknown) {
  const response = await request.fetch(app.origin + url, {
    method, data, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Idempotency-Key': randomUUID() },
  });
  return { status: response.status(), body: await response.json().catch(() => null) };
}

async function signIn(request: APIRequestContext, name: string) {
  const { body } = await api(request, 'POST', '/api/auth/login', undefined, { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD });
  expect(body?.token, name).toBeTruthy();
  return body.token as string;
}

async function upload(request: APIRequestContext, token: string, purpose: string) {
  const { body } = await api(request, 'POST', '/api/uploads/signed', token, { purpose, mime: 'image/png' });
  const put = await request.fetch(app.origin + body.url, {
    method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'image/png' }, data: SAMPLE_PNG,
  });
  expect(put.status()).toBe(204);
  return body.key as string;
}

/** A second approved game with one service, through the real application and review. */
async function approveSecondGame(request: APIRequestContext, token: string, adminToken: string, gameId: string) {
  const policy = await api(request, 'GET', `/api/player/games/${gameId}/policy`, token);
  expect(policy.status).toBe(200);
  const submitted = await api(request, 'POST', '/api/player/applications', token, {
    type: 'ADD_GAME', gameId, rulesAccepted: true, rulesVersion: 'v1', policyVersion: policy.body.policyVersion,
    gameDetails: { gameAccountId: 'second-game', style: 'Calm', introduction: 'Second game for the confirmation test', screenshotKeys: [await upload(request, token, 'player_game_screenshot')] },
    presentation: { coverIntro: 'Second game', coverImageKey: await upload(request, token, 'player_cover') },
    services: [{ name: 'Ludo duo', description: 'Play together', unitPrice: 10, unit: 'match' }],
  });
  expect(submitted.status, JSON.stringify(submitted.body)).toBe(201);
  const decided = await api(request, 'POST', `/api/player/applications/${submitted.body.applicationId}/decision`, adminToken,
    { expectedVersion: submitted.body.version, action: 'APPROVE' });
  expect(decided.status, JSON.stringify(decided.body)).toBe(200);
}

for (const locale of ['en', 'ar'] as const) {
  test(`last service of one game (${locale}): the confirmation says the game will no longer be bookable`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const m = messages[locale];
    const token = await signIn(request, locale === 'en' ? 'pubg' : 'fc');
    const adminToken = await signIn(request, 'admin');
    await approveSecondGame(request, token, adminToken, 'ludo');
    const games = (await api(request, 'GET', '/api/player/me/games', token)).body.games as PlayerGameSummary[];
    const ludo = games.find(row => row.gameId === 'ludo')!;
    const other = games.find(row => row.gameId !== 'ludo' && row.status === 'APPROVED')!;
    expect(ludo.services).toHaveLength(1);
    expect(other.services).toHaveLength(1);

    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Riyadh' });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
    await page.addInitScript(({ value, key, locale }) => {
      localStorage.setItem(key, value);
      localStorage.setItem('le3eb_locale', locale);
    }, { value: token, key: BUSINESS_TOKEN_KEY, locale });
    const shoot = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      if (!shotDir) return;
      mkdirSync(shotDir, { recursive: true });
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(shotDir, `${locale}-${name}.png`), animations: 'disabled' });
    };

    await page.goto(app.origin);
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
    await page.getByRole('button', { name: /Player Center|مركز اللاعب/ }).first().click();
    await page.getByRole('button', { name: /Game Services|خدمات الألعاب/ }).first().click();
    const ludoSection = page.locator('[data-player-game="ludo"]');
    await expect(ludoSection.locator('[data-player-service]')).toHaveCount(1);
    await shoot('01-game-services');

    // The game's only service while the other game still has one: the warning names the game.
    await ludoSection.locator('[data-player-service]').getByRole('button').first().click();
    await page.locator('[data-player-service-delete]').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(m['player.service.deleteLastTitle']);
    await expect(dialog).toContainText(m['player.service.deleteLastConfirm'].replace('{game}', `\u2068${ludo.gameName}\u2069`));
    await shoot('02-last-of-game-confirm');

    // Cancel leaves the service; confirming deletes it and the game shows no services.
    await dialog.getByRole('button', { name: m['player.service.cancel'] }).click();
    await expect(dialog).toHaveCount(0);
    await page.locator('[data-player-service-delete]').click();
    await page.getByRole('dialog').getByRole('button', { name: m['player.service.delete'] }).click();
    await expect(page.getByText(m['player.service.deleted'])).toBeVisible();
    await expect(ludoSection.locator('[data-player-service]')).toHaveCount(0);
    await expect(ludoSection).toContainText(m['player.games.noServices']);
    await shoot('03-game-without-services');

    // The last service on the account keeps the plain confirmation; the server refuses that delete.
    const otherSection = page.locator(`[data-player-game="${other.gameId}"]`);
    await otherSection.locator('[data-player-service]').first().getByRole('button').first().click();
    await page.locator('[data-player-service-delete]').click();
    await expect(page.getByRole('dialog')).toContainText(m['player.service.deleteConfirm']);
    await expect(page.getByRole('dialog')).not.toContainText(m['player.service.deleteLastTitle']);
    await shoot('04-account-last-plain-confirm');
    await context.close();
  });
}
