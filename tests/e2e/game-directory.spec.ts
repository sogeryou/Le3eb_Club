import { GAME_CATALOG } from '../../shared/games';
import { expectGameCovers } from '../helpers/gameCovers';
import type { Page } from '@playwright/test';
import { LEGACY_ADMIN, expect, test } from '../helpers/legacyE2e';

const copy = {
  // "none": the game has no companions at all; "empty": filters are on and nothing matches them.
  ar: { trending: 'العوالم الشائعة', online: 'متصل', none: 'لا يوجد رفقاء لهذه اللعبة بعد', empty: 'لم يتم العثور على أصحاب بهذه الفلاتر' },
  en: { trending: 'Trending Realms', online: 'Online', none: 'No companions for this game yet', empty: 'No EPals found with these filters' },
} as const;
type Locale = keyof typeof copy;

/** The "Trending Realms" section on Home, which previews the first eight games as a card with its online count. */
const trending = (page: Page, locale: Locale) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: copy[locale].trending, exact: true }) });
/** A game card's caption: the game name and its "<n> Online" count. */
const gameCard = (page: Page, locale: Locale, name: string) =>
  trending(page, locale).getByText(name, { exact: true }).locator('..');
const onlineCount = (locale: Locale, count: number | string) => new RegExp(`^${count} ${copy[locale].online}$`);

test('real catalog, zero/one online companion and game-scoped listing', async ({ page, request }, info) => {
  page.setDefaultTimeout(10_000);
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const login = async (email: string, password: string) => {
    const result = await request.post('/api/auth/login', { data: { email, password } });
    expect(result.ok()).toBeTruthy();
    return (await result.json()).token as string;
  };
  const readGames = async () => (await (await request.get('/api/games?region=ar')).json()) as { id: string; name: string; onlineCompanions: number }[];
  expect(await (await request.get('/api/companions')).json()).toEqual([]);
  const initial = await readGames();
  expect(initial).toHaveLength(32);
  expect(initial.every(game => game.onlineCompanions === 0)).toBe(true);
  const nameOf = (id: string) => initial.find(game => game.id === id)!.name;
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.setViewportSize({ width: 1280, height: 1100 });

  // The directory is only shown to signed-in users, so sign in the future applicant first.
  const password = 'card6-local-only-password';
  const email = `catalog-${Date.now()}@local.invalid`;
  const username = 'Catalog PUBG Player';
  expect((await request.post('/api/auth/register', { data: { nationality: 'SA', email, password, username } })).status()).toBe(201);
  const token = await login(email, password);
  const admin = await login(LEGACY_ADMIN.email, LEGACY_ADMIN.password);
  await page.addInitScript(token => {
    localStorage.setItem('business_workbench_token', token);
    sessionStorage.setItem('business_ui_authenticated', '1');
  }, token);

  // Zero companions (Arabic default): each preview game is listed with 0 online,
  // there are no demo companions, and a game page shows the empty state.
  await page.goto('/');
  for (const game of initial.slice(0, 8)) {
    await expect(gameCard(page, 'ar', game.name).getByText(onlineCount('ar', 0))).toBeVisible();
  }
  await expect(trending(page, 'ar').getByText(onlineCount('ar', '\\d+'))).toHaveCount(8);
  await expect(page.getByRole('heading', { name: 'رفقاء متاحون' })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('zero-companions.png'), animations: 'disabled', fullPage: true });
  await expectGameCovers(trending(page, 'ar'), GAME_CATALOG.slice(0, 8));
  await page.getByRole('button', { name: 'عرض الكل', exact: true }).first().click();
  await expectGameCovers(page.locator('section[id^="letter-"]'));
  await page.getByRole('button', { name: nameOf('roblox'), exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: nameOf('roblox') })).toBeVisible();
  await expect(page.getByText(copy.ar.none, { exact: true })).toBeVisible();
  await expect(page.getByText(/League Pro|Tactical Duo|Battle Royale|Open World|4\.2k/)).toHaveCount(0);

  await page.addInitScript(() => localStorage.setItem('le3eb_locale', 'en'));

  // The companion application only offers the real catalog games.
  await page.reload();
  await page.getByRole('button', { name: 'Community', exact: true }).first().click();
  await page.getByRole('button', { name: 'All games', exact: true }).click();
  const picker = page.getByRole('dialog');
  await expect(picker.getByRole('listitem')).toHaveCount(initial.length + 1);
  await expectGameCovers(picker);
  await picker.getByRole('searchbox').fill('CS2');
  await picker.getByRole('button', { name: 'Counter-Strike 2' }).click();
  await expect(page.getByRole('button', { name: 'Counter-Strike 2', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Me', exact: true }).click();
  await page.getByRole('button', { name: /Become a Player/i }).click();
  await expect(page.getByRole('heading', { name: 'Choose Your Game' })).toBeVisible();
  for (const game of initial) await expect(page.getByRole('button', { name: game.name, exact: true })).toBeVisible();
  await expect(page.getByText(/League Pro|Tactical Duo|Battle Royale|Open World/)).toHaveCount(0);
  await expectGameCovers(page.locator('button').filter({ has: page.locator('img[src^="/game"]') }));
  await page.screenshot({ path: info.outputPath('application-catalog.png'), animations: 'disabled', fullPage: true });
  await page.getByRole('button', { name: 'Valorant', exact: true }).click();
  await page.getByRole('button', { name: 'Next Step' }).click();
  // Platform is a row that opens a bottom sheet with the game's own platforms.
  await page.locator('#application-platform').click();
  const platforms = page.getByRole('dialog', { name: 'Platform' });
  await expect(platforms.getByRole('option')).toHaveText(['PC', 'Console']);
  await platforms.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(platforms).toBeHidden();
  await expect(page.locator('#application-role option')).toHaveText(['—', 'Duelist', 'Initiator', 'Controller', 'Sentinel']);
  const saved = await request.put('/api/profile/me/playlinks/pubg', { headers: auth(token), data: { nickname: 'Nova', role: 'Support', rank: 'Gold' } });
  expect(saved.ok()).toBeTruthy();
  const invalid = await request.post('/api/companions/apply', { headers: auth(token), data: { gameName: 'Open World', intro: 'Not supported', hourlyRate: 7 } });
  expect(invalid.status()).toBe(422);
  const applied = await request.post('/api/companions/apply', { headers: auth(token), data: { gameName: 'PUBG Mobile', intro: 'Local catalog verification', hourlyRate: 7 } });
  const companion = await applied.json();
  expect(applied.status()).toBe(201);
  expect((await readGames()).every(game => game.onlineCompanions === 0)).toBe(true);
  expect((await request.post(`/api/admin/companions/${companion.id}/review`, { headers: auth(admin), data: { action: 'APPROVE' } })).ok()).toBeTruthy();

  expect((await request.patch(`/api/companions/${companion.id}/availability`, {
    headers: auth(token), data: { availability: 'ONLINE' },
  })).ok()).toBeTruthy();
  // One approved ONLINE companion: counted under PUBG only, listed on the PUBG page and not on another game's page.
  // Home loads the directory once per session, so reload to pick up the approval.
  await page.reload();
  await expect(gameCard(page, 'en', nameOf('pubg')).getByText(onlineCount('en', 1))).toBeVisible();
  for (const game of initial.slice(0, 8).filter(game => game.id !== 'pubg')) {
    await expect(gameCard(page, 'en', game.name).getByText(onlineCount('en', 0))).toBeVisible();
  }
  await gameCard(page, 'en', nameOf('pubg')).click();
  await expect(page.getByRole('heading', { level: 1, name: nameOf('pubg') })).toBeVisible();
  await expect(page.getByRole('heading', { name: username, exact: true })).toBeVisible();
  // The game page has no sort bar: sorting lives in the filter page under "Sort by", and Play style is not a filter.
  for (const chip of ['Default', 'Orders', 'Rating']) await expect(page.getByRole('button', { name: chip, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  const filters = page.getByRole('dialog', { name: 'Filters' });
  await expect(filters.getByText('Sort by', { exact: true })).toBeVisible();
  await filters.getByRole('button', { name: 'Rating', exact: true }).click();
  await expect(filters.getByRole('button', { name: 'Rating', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#filter-rank')).toBeVisible();
  await expect(page.locator('#filter-style')).toHaveCount(0);
  await expect(filters.getByText('Play style')).toHaveCount(0);
  await expect(page.locator('#filter-platform')).toHaveCount(0);
  await page.locator('#filter-role').selectOption('Support');
  await page.getByRole('button', { name: 'Apply Filters' }).click();
  await expect(page.getByRole('heading', { name: username, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await page.locator('#filter-role').selectOption('Sniper');
  await page.getByRole('button', { name: 'Apply Filters' }).click();
  await expect(page.getByText(copy.en.empty, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Reset Filters' }).click();
  await page.screenshot({ path: info.outputPath('one-pubg-companion.png'), animations: 'disabled', fullPage: true });
  await page.reload();
  await gameCard(page, 'en', nameOf('fc')).click();
  await expect(page.getByRole('heading', { level: 1, name: nameOf('fc') })).toBeVisible();
  await expect(page.getByText(copy.en.none, { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: username, exact: true })).toHaveCount(0);

  // Only ONLINE companions count as online.
  const available = (value: string) => request.patch(`/api/companions/${companion.id}/availability`, { headers: auth(token), data: { availability: value } });
  expect((await available('OFFLINE')).ok()).toBeTruthy();
  expect((await readGames()).find(g => g.id === 'pubg')?.onlineCompanions).toBe(0);
  expect((await available('BUSY')).ok()).toBeTruthy();
  expect((await readGames()).find(g => g.id === 'pubg')?.onlineCompanions).toBe(0);
  expect((await available('ONLINE')).ok()).toBeTruthy();
  expect((await readGames()).find(g => g.id === 'pubg')?.onlineCompanions).toBe(1);
});
