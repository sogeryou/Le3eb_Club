import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import type { PlayerGamePolicy, PlayerGameSummary } from '../../shared/playerApplications';
import { workCopy } from '../../shared/playerWork';
import { messages } from '../../client/i18n/messages';
import type { Locale } from '../../client/i18n/locale';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * A player manages their own services on an approved game, against a disposable server: add one
 * (the price must sit in the game's range), change its price, pause and relist it, delete it after
 * a confirmation, and learn that the last service cannot be deleted.
 *
 * Set SERVICE_SCREENSHOTS=<dir> to also write 390×844 phone screenshots in English and Arabic.
 */
const shotDir = process.env.SERVICE_SCREENSHOTS ? path.resolve(process.env.SERVICE_SCREENSHOTS) : null;
let app: Awaited<ReturnType<typeof isolatedApp>>;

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

async function get<T>(request: APIRequestContext, url: string, token: string): Promise<T> {
  const response = await request.get(app.origin + url, { headers: { Authorization: 'Bearer ' + token } });
  expect(response.status(), url).toBe(200);
  return response.json() as Promise<T>;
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

for (const locale of ['en', 'ar', 'tr'] as const) {
  test(`work stats periods and service access (${locale})`, async ({ browser, request }) => {
    const { page, context, shoot } = await phone(browser, await signIn(request, 'freefire'), locale);
    try {
      page.setDefaultTimeout(45_000);
      await page.goto(app.origin);
      await page.getByRole('button', { name: messages[locale]['nav.me'], exact: true }).first().click();
      await page.getByRole('button', { name: /Player Center|مركز اللاعب|Oyuncu Merkezi/ }).first().click();
      const copy = workCopy[locale];
      const panel = page.getByRole('region', { name: copy.title });
      await expect(panel.getByText(copy.none)).toBeVisible();
      await expect(panel.getByRole('button', { name: copy['7'] })).toHaveAttribute('aria-pressed', 'true');
      for (const period of ['1', '30', '7'] as const) {
        const button = panel.getByRole('button', { name: copy[period] });
        await button.click();
        await expect(button).toHaveAttribute('aria-pressed', 'true');
      }
      await shoot('work-stats');
      await page.getByRole('button', { name: /Game Services|خدمات الألعاب|Oyun Hizmetleri/ }).first().click();
      await expect(page.locator('[data-player-games]')).toBeVisible();
    } finally {
      await context.close();
    }
  });
}

for (const locale of ['en', 'ar'] as const) {
  test(`player services (${locale}): add, edit the price, pause and relist, delete; the last one stays`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const m = messages[locale];
    // Each locale uses its own seeded player, so the two runs do not share services.
    const token = await signIn(request, locale === 'en' ? 'pubg' : 'fc');
    const adminToken = await signIn(request, 'admin');
    const seeded = (await get<{ games: PlayerGameSummary[] }>(request, '/api/player/me/games', token)).games.find(row => row.status === 'APPROVED')!;
    expect(seeded, 'an approved seeded game').toBeTruthy();
    // The default is one service per game; the platform allows three for this game (admin API, no console page yet).
    const raised = await request.fetch(app.origin + `/api/admin/game-policies/${seeded.gameId}`, {
      method: 'PATCH', headers: { Authorization: 'Bearer ' + adminToken }, data: { maxServicesPerGame: 3, reason: 'More service slots for this game.' },
    });
    expect(raised.status(), await raised.text()).toBe(200);
    const game = (await get<{ games: PlayerGameSummary[] }>(request, '/api/player/me/games', token)).games.find(row => row.gameId === seeded.gameId)!;
    expect(game.maxServicesPerGame).toBe(3);
    const policy = await get<PlayerGamePolicy>(request, `/api/player/games/${game.gameId}/policy`, token);
    const range = policy.priceRanges.find(row => row.enabled && policy.allowedUnits.includes(row.unit))!;
    const startCount = game.services.length;

    const { page, context, shoot } = await phone(browser, token, locale);
    await openGameServices(page, locale);
    const section = page.locator(`[data-player-game="${game.gameId}"]`);
    await expect(section.locator('[data-player-service]')).toHaveCount(startCount);
    await expect(section).toContainText(m['player.service.slots'].replace('{used}', String(startCount)).replace('{max}', String(game.maxServicesPerGame)));
    await shoot('svc-01-game-services');

    // Add: a price outside the range is refused next to the field.
    await section.locator(`[data-player-add-service="${game.gameId}"]`).click();
    const form = page.locator('[data-player-service-form="add"]');
    await expect(form.getByLabel(m['player.apply.unit'])).toBeVisible();
    await form.getByLabel(m['player.apply.serviceName']).fill(locale === 'ar' ? 'لعب ثنائي' : 'Duo session');
    await form.getByLabel(m['player.apply.serviceDescription']).fill(locale === 'ar' ? 'نلعب معًا ونرفع التصنيف.' : 'We queue together and climb.');
    await form.getByLabel(m['player.apply.unit']).selectOption(range.unit);
    await form.getByLabel(m['player.apply.price']).fill(String(range.maxCoins + 1));
    await form.getByRole('button', { name: m['player.service.save'] }).click();
    await expect(form.getByRole('alert')).toHaveText(m['player.error.price'].replace('{min}', String(range.minCoins)).replace('{max}', String(range.maxCoins)));
    await shoot('svc-02-add-price-error');
    await form.getByLabel(m['player.apply.price']).fill(String(range.minCoins));
    await form.getByRole('button', { name: m['player.service.save'] }).click();
    await expect(page.getByText(m['player.service.added'])).toBeVisible();
    await expect(section.locator('[data-player-service]')).toHaveCount(startCount + 1);

    // Edit the price of the new service.
    const added = section.locator('[data-player-service]').filter({ hasText: locale === 'ar' ? 'لعب ثنائي' : 'Duo session' });
    await added.getByRole('button').first().click();
    const edit = page.locator('[data-player-service-form="edit"]');
    await expect(edit.getByLabel(m['player.apply.price'])).toHaveValue(String(range.minCoins));
    await shoot('svc-03-edit');
    await edit.getByLabel(m['player.apply.price']).fill(String(range.maxCoins));
    await edit.getByRole('button', { name: m['player.service.save'] }).click();
    await expect(page.getByText(m['player.service.saved'])).toBeVisible();

    // Pause, then relist.
    await added.getByRole('button', { name: m['player.service.pause'] }).click();
    await expect(added).toHaveAttribute('data-listed', 'false');
    await expect(added).toContainText(m['player.service.paused']);
    await shoot('svc-04-paused');
    await added.getByRole('button', { name: m['player.service.resume'] }).click();
    await expect(added).toHaveAttribute('data-listed', 'true');

    // Delete, after a confirmation.
    await added.getByRole('button').first().click();
    await page.locator('[data-player-service-delete]').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(m['player.service.deleteConfirm']);
    await shoot('svc-05-delete-confirm');
    await dialog.getByRole('button', { name: m['player.service.delete'] }).click();
    await expect(page.getByText(m['player.service.deleted'])).toBeVisible();
    await expect(section.locator('[data-player-service]')).toHaveCount(startCount);

    // The last service anywhere cannot be deleted; the player is told to edit or pause it instead.
    const services = (await get<{ games: PlayerGameSummary[] }>(request, '/api/player/me/games', token)).games
      .filter(row => row.status === 'APPROVED').flatMap(row => row.services);
    if (services.length === 1) {
      await section.locator('[data-player-service]').first().getByRole('button').first().click();
      await page.locator('[data-player-service-delete]').click();
      await page.getByRole('dialog').getByRole('button', { name: m['player.service.delete'] }).click();
      await expect(page.getByText(m['player.service.lastRequired'])).toBeVisible();
      await shoot('svc-06-last-service');
    }
    await context.close();
  });
}

test('a paid order appears in work stats after settlement', async ({ browser, request }) => {
  const buyer = await signIn(request, 'buyer1');
  const player = await signIn(request, 'freefire');
  const post = async (token: string, route: string, data = {}) => {
    const response = await request.post(app.origin + '/api/' + route, { headers: { Authorization: 'Bearer ' + token }, data });
    expect(response.ok(), route).toBe(true);
    return response.json();
  };
  const policy = await get<{ policyId: string }>(request, '/api/money/policy', buyer);
  const packs = await get<{ id: string; amount: number }[]>(request, '/api/recharge/packages', buyer);
  const payment = await post(buyer, 'recharge/create', {
    packageId: packs.find(pack => pack.amount === 1)!.id, paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId,
  });
  await post(buyer, 'recharge/verify', { orderId: payment.id, transactionId: 'work-test', receipt: 'sandbox-ok', status: 'SUCCESS' });
  const order = await post(buyer, 'orders', { companionId: 'local_cp_freefire', quantity: 3 });
  const path = 'orders/' + order.id;
  await post(player, path + '/accept');
  await post(player, path + '/start');
  await post(buyer, path + '/start');
  await post(buyer, path + '/complete');
  const { page, context, shoot } = await phone(browser, player, 'en');
  try {
    await page.goto(app.origin);
    await page.getByRole('button', { name: messages.en['nav.me'], exact: true }).first().click();
    await page.getByRole('button', { name: 'Player Center', exact: true }).first().click();
    const panel = page.getByRole('region', { name: workCopy.en.title });
    await expect(panel.getByText('21', { exact: true })).toBeVisible();
    await expect(panel.getByText('3', { exact: true })).toBeVisible();
    await shoot('work-paid');
  } finally {
    await context.close();
  }
});
