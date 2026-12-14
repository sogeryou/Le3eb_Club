/**
 * Community redesign (prototype v4, batch 1): feed, post detail and comments, composer,
 * notification center and contacts, in English, Arabic (RTL) and Turkish at phone width.
 *
 * FRONTEND_V4_SHOTS=1 also writes the acceptance screenshots to docs/testing/frontend-v4/batch1.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { communityCopy } from '../../client/original/communityCopy';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { messages } from '../../client/i18n/messages';
import { ticketCopy } from '../../client/original/ticketCopy';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

type Locale = 'en' | 'ar' | 'tr';
// English runs last: it is the pass that likes, deletes and marks notifications read.
const LOCALES: Locale[] = ['ar', 'tr', 'en'];
const shotDir = process.env.FRONTEND_V4_SHOTS ? path.resolve('docs/testing/frontend-v4/batch1') : null;
const tabs: Record<Locale, { community: string; messages: string }> = {
  en: { community: 'Community', messages: 'Messages' },
  ar: { community: 'المجتمع', messages: 'الرسائل' },
  tr: { community: 'Topluluk', messages: 'Mesajlar' },
};
const turkishCommunity = { newPost: 'Yeni gönderi', allGames: 'Tüm oyunlar', selectGame: 'Oyun seç', publish: 'Yayımla', comments: 'Yorumlar' };
const LIKE = 'rgb(255, 77, 109)';

const box = async (target: Locator) => {
  const result = await target.boundingBox();
  if (!result) throw new Error('Element is not laid out');
  return result;
};
/** Every visible control inside the scope is at least 44 by 44, and neighbours in a row sit 8px apart. */
async function expectTouchTargets(scope: Locator, label: string, gaps = true) {
  const sizes = await scope.locator('button, a').evaluateAll(nodes => nodes
    .map(node => ({ rect: node.getBoundingClientRect(), name: node.getAttribute('aria-label') || node.textContent || '' }))
    .filter(({ rect }) => rect.width > 0 && rect.height > 0)
    .map(({ rect, name }) => ({ name, width: rect.width, height: rect.height, left: rect.left, right: rect.right, top: rect.top })));
  expect(sizes.length, label).toBeGreaterThan(0);
  for (const size of sizes) {
    expect(size.width, `${label}: ${size.name} width`).toBeGreaterThanOrEqual(44);
    expect(size.height, `${label}: ${size.name} height`).toBeGreaterThanOrEqual(44);
  }
  if (gaps) for (const a of sizes) for (const b of sizes) {
    if (a === b || Math.abs(a.top - b.top) > 4 || b.left < a.left) continue;
    expect(b.left - a.right, `${label}: gap between ${a.name} and ${b.name}`).toBeGreaterThanOrEqual(8 - 0.5);
  }
}
const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('community, post, composer, notifications and contacts follow the v4 prototype in en/ar/tr', async ({ browser }) => {
  test.setTimeout(240_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  if (shotDir) mkdirSync(shotDir, { recursive: true });
  const shot = async (page: Page, name: string, locale: Locale) => {
    if (!shotDir) return;
    // Park the pointer so no control is captured in its hover state.
    await page.mouse.move(195, 3);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shotDir, `${name}-${locale}.png`), animations: 'disabled' });
  };
  const api = async (method: string, url: string, token?: string, body?: unknown) => {
    const res = await fetch(app.origin + url, {
      method,
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${text}`);
    return text ? JSON.parse(text) : undefined;
  };
  const login = async (email: string) => (await api('POST', '/api/auth/login', undefined, { email, password: LOCAL_SEED_PASSWORD })).token as string;
  const photo = new Uint8Array(readFileSync('client/public/game-pubg.jpg'));
  const createPost = async (token: string, content: string, gameId: string | null, withImage = false) => {
    const form = new FormData();
    form.set('metadata', JSON.stringify({ clientId: randomUUID(), content, gameId }));
    if (withImage) form.append('images', new Blob([photo], { type: 'image/jpeg' }), 'highlight.jpg');
    const res = await fetch(app.origin + '/api/community/posts', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form });
    if (res.status !== 201) throw new Error('post failed ' + res.status + ' ' + await res.text());
    return res.json() as Promise<{ id: string }>;
  };
  type Thread = { id: string; content: string; replies?: Thread[] };
  /** Adds a comment and returns its id. */
  const comment = async (token: string, postId: string, content: string, replyToId?: string) => {
    const post = await api('POST', `/api/community/posts/${postId}/comments`, token, { clientId: randomUUID(), content, ...(replyToId ? { replyToId } : {}) }) as { commentsList: Thread[] };
    const all = post.commentsList.flatMap(row => [row, ...(row.replies ?? [])]);
    return all.find(row => row.content === content)!.id;
  };
  const follow = (token: string, userId: string) => api('PUT', '/api/relationships', token, { userId, action: 'follow' });

  try {
    const layla = await login('buyer1@local.le3eb.invalid');
    const omar = await login('buyer2@local.le3eb.invalid');
    const yusuf = await login('pubg@local.le3eb.invalid');
    const mert = await login('fc@local.le3eb.invalid');
    // Ordinary names instead of the "[LOCAL] …" seed labels.
    for (const [token, username] of [[layla, 'Layla Haddad'], [omar, 'Omar Saleh'], [yusuf, 'Yusuf Kaya'], [mert, 'Mert Demir']]) {
      await api('PATCH', '/api/profile/me', token, { username });
    }

    await createPost(mert, 'Ludo room open every evening at 8. Voice on, no pressure.', null);
    await createPost(yusuf, 'Tournament highlight from last night', 'pubg', true);
    const squad = await createPost(omar, 'Anyone up for ranked tonight? Need two more for the squad.', 'pubg');
    const laylaComment = await comment(layla, squad.id, 'I’m in after 9.');
    await comment(omar, squad.id, 'Perfect, I’ll send an invite.', laylaComment);
    await comment(yusuf, squad.id, 'Count me.');
    await comment(mert, squad.id, 'أنا معكم بعد العشاء.');
    // A deleted parent whose reply survives: no placeholder, the reply stays and stays counted.
    const removedParent = await comment(mert, squad.id, 'Parent comment that gets deleted');
    await comment(yusuf, squad.id, 'Reply that outlives its parent', removedParent);
    await api('DELETE', `/api/community/posts/${squad.id}/comments/${removedParent}`, mert);
    await api('PUT', `/api/community/posts/${squad.id}/like`, yusuf, { liked: true });
    await api('PUT', `/api/community/posts/${squad.id}/comments/${laylaComment}/like`, yusuf, { liked: true });
    // Layla: friends with Omar, follows Yusuf, followed by Mert.
    await follow(layla, 'local_buyer_2');
    await follow(layla, 'local_player_pubg');
    await follow(omar, 'local_buyer_1');
    await follow(mert, 'local_buyer_1');

    const open = async (b: Browser, locale: Locale) => {
      const context = await b.newContext({ viewport: { width: 390, height: 844 } });
      await context.addInitScript(({ authToken, key, loc }) => {
        localStorage.setItem(key, authToken);
        localStorage.setItem('le3eb_locale', loc);
      }, { authToken: layla, key: BUSINESS_TOKEN_KEY, loc: locale });
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      await page.goto(app.origin);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      return { context, page };
    };
    const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();

    for (const locale of LOCALES) {
      const c = locale === 'tr' ? turkishCommunity : communityCopy[locale === 'ar' ? 'Arabic' : 'English'];
      const s = (text: string, arabic?: string) => sourceCopy(locale, text, arabic);
      const { context, page } = await open(browser, locale);
      try {
        // --- Feed ---
        await button(page, tabs[locale].community).click();
        const squadCard = page.locator('article').filter({ hasText: 'Anyone up for ranked tonight?' });
        await expect(squadCard).toBeVisible();
        const filter = button(page, c.allGames);
        const feedTabs = page.getByRole('group', { name: communityCopy[locale === 'ar' ? 'Arabic' : 'English'].feed }).or(page.getByRole('group', { name: 'Gönderileri sırala' }));
        const [filterBox, tabsBox] = [await box(filter), await box(feedTabs)];
        // The game filter sits on the tab row, at the end edge.
        expect(Math.abs((filterBox.y + filterBox.height / 2) - (tabsBox.y + tabsBox.height / 2))).toBeLessThan(6);
        if (locale === 'ar') expect(filterBox.x).toBeLessThan(tabsBox.x);
        else expect(filterBox.x).toBeGreaterThan(tabsBox.x);
        expect(await noSidewaysScroll(page)).toBe(true);
        // Tab labels stay on one line in every language.
        expect(tabsBox.height).toBeLessThanOrEqual(48);
        // No quick-follow dot on the avatar, no "Comments" word on the card, heart for likes.
        await expect(squadCard.locator('svg.lucide-plus')).toHaveCount(0);
        await expect(squadCard.locator('svg.lucide-heart')).toHaveCount(1);
        await expect(squadCard.locator('svg.lucide-thumbs-up')).toHaveCount(0);
        await expect(squadCard.getByText(c.comments)).toHaveCount(0);
        const commentCount = squadCard.getByRole('button', { name: new RegExp('^' + c.comments + ' \\d+$') });
        await expect(commentCount).toHaveText('5');
        await expectTouchTargets(squadCard, `${locale} feed card`);
        // Turkish tab labels are long: with a wide system font the tabs may scroll under the filter, so a
        // clipped tab's box can overlap it. English and Arabic must fit without scrolling.
        const tabsFit = await feedTabs.evaluate(group => group.parentElement!.scrollWidth <= group.parentElement!.clientWidth);
        if (locale !== 'tr') expect(tabsFit, `${locale} feed tabs fit beside the filter`).toBe(true);
        await expectTouchTargets(page.locator('header').filter({ has: filter }), `${locale} feed header`, tabsFit);
        await shot(page, 'community', locale);

        if (locale === 'en') {
          // Like: grey outline heart, then a solid #FF4D6D heart with the count in the same colour.
          const like = squadCard.getByRole('button', { name: /^Likes \d+$/ });
          await expect(like).toHaveAttribute('aria-pressed', 'false');
          await expect(like.locator('svg')).toHaveCSS('fill', 'none');
          await like.click();
          await expect(like).toHaveAttribute('aria-pressed', 'true');
          await expect(like).toHaveText('2');
          await expect(like).toHaveCSS('color', LIKE);
          await expect(like.locator('svg')).toHaveCSS('fill', LIKE);
          await expect(page.getByRole('button', { name: /refresh/i })).toHaveCount(0);
        }

        // --- Post detail ---
        await squadCard.getByText('Anyone up for ranked tonight?').click();
        const comments = page.locator('#community-comments');
        await expect(comments.getByRole('heading')).toHaveText(new RegExp(c.comments + '\\s*5'));
        // "Name · time" with the game on the next line; no "View services".
        const postHeader = page.locator('article').first();
        const [nameBox, gameBox] = [await box(postHeader.getByText('Omar Saleh')), await box(postHeader.getByText('PUBG Mobile'))];
        expect(gameBox.y).toBeGreaterThan(nameBox.y + nameBox.height - 4);
        await expect(page.getByText(s('View services'))).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'View services' })).toHaveCount(0);
        // A reply carries a grey "Reply to X" line and is indented behind a line on the start edge.
        const reply = comments.locator('li li').filter({ hasText: 'Perfect, I’ll send an invite.' });
        await expect(reply.getByText(locale === 'tr' ? 'Layla Haddad kişisine yanıtla' : communityCopy[locale === 'ar' ? 'Arabic' : 'English'].replyTo('Layla Haddad'), { exact: true })).toBeVisible();
        const thread = reply.locator('xpath=ancestor::ul[1]');
        await expect(thread).toHaveCSS(locale === 'ar' ? 'border-right-width' : 'border-left-width', '2px');
        const parentText = await box(comments.getByText('I’m in after 9.'));
        const replyText = await box(reply.getByText('Perfect, I’ll send an invite.'));
        if (locale === 'ar') expect(replyText.x + replyText.width).toBeLessThan(parentText.x + parentText.width);
        else expect(replyText.x).toBeGreaterThan(parentText.x);
        await expect(comments.getByText('I’m in after 9.')).toHaveCSS('font-size', '15px');
        // Deleted comments leave no placeholder; a surviving reply stays.
        await expect(comments.getByText('Parent comment that gets deleted')).toHaveCount(0);
        await expect(comments.getByText(s('Comment deleted', 'تم حذف التعليق'))).toHaveCount(0);
        await expect(comments.getByText('Reply that outlives its parent')).toBeVisible();
        await expectTouchTargets(comments.locator('ul').first(), `${locale} comments`);
        await expectTouchTargets(postHeader, `${locale} post`);
        expect(await noSidewaysScroll(page)).toBe(true);
        await shot(page, 'post', locale);

        if (locale === 'en') {
          const row = (text: string) => comments.locator('[id^="community-comment-"]').filter({ hasText: text }).last();
          // Others' comments get Report at the end of the row; my own gets Delete.
          await expect(row('Count me.').getByRole('button', { name: 'Report comment' })).toBeVisible();
          await expect(row('Count me.').getByRole('button', { name: 'Reply to Yusuf Kaya' })).toHaveText('Reply');
          // Comment like uses the same heart.
          const commentLike = row('Count me.').getByRole('button', { name: /^Likes on comment by Yusuf Kaya/ });
          await commentLike.click();
          await expect(commentLike).toHaveCSS('color', LIKE);
          // Write a comment, then delete it: the row disappears and the count goes back down.
          await page.getByRole('textbox', { name: 'Write a comment…' }).fill('Draft I will delete');
          await page.getByRole('button', { name: 'Send', exact: true }).click();
          await expect(comments.getByRole('heading')).toHaveText(/Comments\s*6/);
          await row('Draft I will delete').getByRole('button', { name: 'Delete comment' }).click();
          await page.getByRole('dialog').getByRole('button', { name: 'Delete comment' }).click();
          await expect(comments.getByText('Draft I will delete')).toHaveCount(0);
          await expect(comments.getByText('Comment deleted')).toHaveCount(0);
          await expect(comments.getByRole('heading')).toHaveText(/Comments\s*5/);
          await expect(page.locator('article').first().getByRole('link', { name: 'Comments 5' })).toHaveText('5');
        }

        // --- Composer and game picker ---
        await page.getByRole('button', { name: s('Back', 'رجوع'), exact: true }).first().click();
        await button(page, c.newPost).click();
        const composer = page.getByRole('dialog', { name: c.newPost });
        const publish = composer.getByRole('button', { name: c.publish, exact: true });
        await expect(publish).toBeDisabled();
        const publishBox = await box(publish);
        expect(publishBox.width).toBeGreaterThan(300);
        await shot(page, 'compose', locale);
        // The Game row opens the "Select a game" list page.
        await composer.locator('button[aria-haspopup="dialog"]').click();
        const picker = page.getByRole('dialog', { name: c.selectGame });
        await expect(picker.getByRole('heading', { name: c.selectGame })).toBeVisible();
        await shot(page, 'gamepick', locale);
        await picker.getByRole('button', { name: 'PUBG Mobile' }).click();
        await expect(composer.locator('button[aria-haspopup="dialog"]')).toContainText('PUBG Mobile');
        await composer.getByRole('textbox').fill('Squad night');
        await expect(publish).toBeEnabled();
        expect(await noSidewaysScroll(page)).toBe(true);
        await composer.getByRole('button', { name: s('Back', 'رجوع'), exact: true }).click();

        // --- Notifications ---
        await button(page, tabs[locale].messages).click();
        await page.getByRole('button', { name: s('Notifications'), exact: true }).first().click();
        const social = page.getByRole('region', { name: s('Social notifications', 'الإشعارات الاجتماعية') });
        await expect(social.getByText('Omar Saleh').first()).toBeVisible();
        await expect(page.getByRole('button', { name: s('My reports', 'بلاغاتي') })).toHaveCount(0);
        await expect(social.getByRole('button', { name: s('Mark all as read', 'قراءة الكل') })).toHaveCount(0);
        const markAll = page.getByRole('button', { name: ticketCopy[locale].markAllRead, exact: true });
        await expect(markAll).toHaveCount(1);
        const tabWidths = await Promise.all((['Order', 'Social', 'System'] as const)
          .map(async name => (await box(button(page, locale === 'ar' ? { Order: 'الطلبات', Social: 'التفاعلات', System: 'النظام' }[name] : s(name)))).width));
        expect(Math.max(...tabWidths) - Math.min(...tabWidths)).toBeLessThan(1);
        expect(await noSidewaysScroll(page)).toBe(true);
        await shot(page, 'notifications', locale);
        if (locale === 'en') {
          const unread = social.getByLabel('Unread');
          expect(await unread.count()).toBeGreaterThan(0);
          await markAll.click();
          await page.getByRole('button', { name: 'Confirm', exact: true }).click();
          await expect(unread).toHaveCount(0);
          await expect(markAll).toBeDisabled();
        }

        // --- Contacts ---
        await page.getByRole('button', { name: s('Back', 'رجوع'), exact: true }).first().click();
        await page.getByRole('button', { name: s('Contacts', 'جهات الاتصال'), exact: true }).first().click();
        const m = messages[locale];
        const contactTabs = [m['contacts.tabFriends'], m['contacts.tabFollowing'], m['contacts.tabFollowers']].map(name => button(page, name));
        const contactBoxes = await Promise.all(contactTabs.map(box));
        const widths = contactBoxes.map(item => item.width);
        expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
        // Together the three tabs span the row between the page gutters.
        expect(widths.reduce((sum, width) => sum + width, 0)).toBeGreaterThan(390 - 2 * 24 - 1);
        const list = page.locator('ul').filter({ hasText: 'Omar Saleh' });
        await expect(list.getByRole('button')).toHaveCount(1);
        await shot(page, 'contacts', locale);
        await contactTabs[1].click();
        await expect(list.getByRole('button')).toHaveCount(2);
        await expect(list.getByRole('button', { name: /follow/i })).toHaveCount(0);
        await contactTabs[2].click();
        await expect(page.locator('ul').filter({ hasText: 'Mert Demir' }).getByRole('button')).toHaveCount(2);
        expect(await noSidewaysScroll(page)).toBe(true);
      } finally {
        await context.close();
      }
    }
  } finally {
    await app.stop();
  }
});
