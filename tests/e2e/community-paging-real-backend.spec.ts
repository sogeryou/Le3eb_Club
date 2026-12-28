import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { communityCopy } from '../../client/original/communityCopy';
import { messages } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * The community tab against a real, disposable backend: the feed is read a page at a time and
 * the next page loads on scroll; the search box asks the server; a post can be bookmarked and
 * shows up under Me > My Favourites; Share copies a link on this site, and opening that link
 * lands on the post after signing in. Walked in English and in Arabic, by two readers.
 *
 * Set COMMUNITY_SCREENSHOTS=<dir> to also write the 390×844 phone screenshots of this run.
 */
const shotDir = process.env.COMMUNITY_SCREENSHOTS ? path.resolve(process.env.COMMUNITY_SCREENSHOTS) : null;
const total = 25;
let app: Awaited<ReturnType<typeof isolatedApp>>;
const postIds: string[] = [];

async function signIn(request: APIRequestContext, name: string) {
  const login = await request.post(app.origin + '/api/auth/login', { data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  return (await login.json()).token as string;
}

test.beforeAll(async ({ request }) => {
  test.setTimeout(180_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
  const author = await signIn(request, 'buyer1');
  for (let index = 1; index <= total; index += 1) {
    const content = index === 7 ? 'Zebra squad wanted for ranked tonight' : `Squad night number ${index}`;
    const response = await request.post(app.origin + '/api/community/posts', {
      headers: { Authorization: 'Bearer ' + author },
      multipart: { metadata: JSON.stringify({ clientId: randomUUID(), content, gameId: 'pubg' }) },
    });
    expect(response.status(), `post ${index}`).toBe(201);
    postIds.push((await response.json()).id);
  }
});
test.afterAll(async () => { await app?.stop(); });

for (const [locale, reader] of [['en', 'buyer2'], ['ar', 'fc']] as const) {
  test(`community: paged feed, search, favourites, share and a shared link (${locale})`, async ({ browser, request }) => {
    test.setTimeout(240_000);
    const c = communityCopy[locale === 'ar' ? 'Arabic' : 'English'];
    const m = messages[locale];
    const token = await signIn(request, reader);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: app.origin });
    await context.addInitScript(({ key, value, lang }) => {
      // The phone share sheet is not there in a desktop browser: the link is copied instead.
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      if (!sessionStorage.getItem('signed-out')) localStorage.setItem(key, value);
      localStorage.setItem('le3eb_locale', lang);
    }, { key: BUSINESS_TOKEN_KEY, value: token, lang: locale });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const reads: URL[] = [];
    page.on('request', item => {
      const url = new URL(item.url());
      if (item.method() === 'GET' && url.pathname === '/api/community/posts') reads.push(url);
    });
    const shoot = async (name: string, target: Page = page, top = true) => {
      if (!shotDir) return;
      mkdirSync(shotDir, { recursive: true });
      await target.mouse.move(0, 0);
      if (top) await target.evaluate(() => window.scrollTo(0, 0));
      await target.waitForTimeout(400);
      await target.screenshot({ path: path.join(shotDir, `${locale}-${name}.png`) });
    };

    await page.goto(app.origin);
    await page.getByRole('button', { name: m['nav.community'], exact: true }).first().click();
    const cards = page.locator('[data-community-post]');

    // The first page: 20 posts, newest first, asked for as one page of the Hot feed.
    await expect(cards).toHaveCount(20);
    await expect(cards.first()).toContainText(`Squad night number ${total}`);
    const first = reads.find(url => url.searchParams.get('limit') === '20' && !url.searchParams.has('cursor'))!;
    expect(first.searchParams.get('feed')).toBe('hot');
    await shoot('01-feed');

    // The end of the feed scrolls into view: the rest comes with the server's cursor.
    await page.locator('[data-next-page]').scrollIntoViewIfNeeded();
    await expect(cards).toHaveCount(total);
    await expect(page.locator('[data-next-page]')).toHaveCount(0);
    expect(reads.some(url => url.searchParams.has('cursor'))).toBe(true);
    await cards.last().scrollIntoViewIfNeeded();
    await shoot('02-next-page', page, false);

    // Search: the server matches the words.
    await page.getByRole('button', { name: c.search, exact: true }).click();
    const box = page.getByRole('searchbox', { name: c.search });
    await box.fill('zebra');
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Zebra squad wanted');
    expect(reads.some(url => url.searchParams.get('q') === 'zebra')).toBe(true);
    await shoot('03-search');
    await box.fill('nothing like this anywhere');
    await expect(page.getByRole('heading', { name: c.searchEmpty })).toBeVisible();
    await shoot('04-search-empty');
    await page.getByRole('button', { name: c.clearSearch, exact: true }).last().click();
    await expect(cards).toHaveCount(20);

    // Bookmark a post on its page; only the reader sees the mark.
    await cards.getByText('Squad night number 12', { exact: true }).click();
    const bookmark = page.getByRole('button', { name: c.favorite, exact: true });
    await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
    await bookmark.click();
    await expect(page.getByRole('button', { name: c.unfavorite, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await shoot('05-post-favourited');

    // Share copies a link on this site that opens the post.
    await page.getByRole('button', { name: locale === 'ar' ? 'خيارات المنشور' : 'Post options' }).click();
    await page.getByRole('button', { name: c.share, exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: locale === 'ar' ? 'تم نسخ الرابط.' : 'Link copied.' })).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toBe(`${app.origin}/?postId=${encodeURIComponent(postIds[11])}`);
    await shoot('06-link-copied');

    // Me > My Favourites lists it.
    await page.getByRole('button', { name: c.back }).first().click();
    await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
    await expect(page.getByRole('button', { name: c.favorites })).toBeVisible();
    await shoot('07-me-favourites-row');
    await page.getByRole('button', { name: c.favorites }).click();
    const saved = page.locator('[data-community-post]');
    await expect(saved).toHaveCount(1);
    await expect(saved).toContainText('Squad night number 12');
    await shoot('08-my-favourites');

    // Opening the shared link signed out: sign in, then land on the post.
    await page.evaluate(key => { sessionStorage.setItem('signed-out', '1'); localStorage.removeItem(key); }, BUSINESS_TOKEN_KEY);
    await page.goto(link);
    await expect(page).toHaveURL(`${app.origin}/`);
    await page.getByRole('button', { name: locale === 'ar' ? 'تسجيل الدخول' : 'Log in', exact: true }).click();
    await page.getByRole('tab', { name: locale === 'ar' ? 'كلمة المرور' : 'Password', exact: true }).click();
    await page.getByRole('textbox', { name: locale === 'ar' ? /^البريد/ : /^Email/ }).fill(reader + '@local.le3eb.invalid');
    const password = page.getByLabel(locale === 'ar' ? /^كلمة المرور/ : /^Password/).last();
    await password.fill(LOCAL_SEED_PASSWORD);
    await password.press('Enter');
    await expect(page.getByRole('heading', { name: c.post, exact: true })).toBeVisible();
    await expect(page.getByText('Squad night number 12', { exact: true })).toBeVisible();
    await shoot('09-opened-from-link');
    await context.close();
  });
}
