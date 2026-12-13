/**
 * Screenshot evidence for the UI simplification card (docs/testing/ui-simplify).
 *
 * Runs against a disposable local backend (isolatedApp) with renamed local seed accounts,
 * at a 390px phone width, in English, Arabic (RTL) and Turkish.
 *
 *   SHOT_PHASE=before pnpm exec playwright test -c scripts/ui-simplify/playwright.config.ts
 *   SHOT_PHASE=after  pnpm exec playwright test -c scripts/ui-simplify/playwright.config.ts
 *
 * The same script runs before and after the change, so every item gets a matching pair.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { welcomeCopy } from '../../client/components/auth/welcomeCopy';
import { ticketCopy } from '../../client/original/ticketCopy';
import { accountDeletionCopy } from '../../client/components/accountDeletionCopy';
import { createAssetLedgerService } from '../../backend/domain/assetLedger';
import { regionCopy } from '../../client/components/RegionChangePanel';
import { LOCAL_SEED_PASSWORD } from '../seed-local';
import { isolatedApp } from '../../tests/helpers/isolatedApp';

type Locale = 'en' | 'ar' | 'tr';
const LOCALES: Locale[] = ['en', 'ar', 'tr'];
const phase = process.env.SHOT_PHASE === 'after' ? 'after' : 'before';
const outDir = path.resolve('docs/testing/ui-simplify');

const NAMES: Record<string, string> = {
  local_admin: 'Support Team',
  local_content_admin: 'Content Review',
  local_buyer_1: 'Layla Haddad',
  local_buyer_2: 'Omar Saleh',
  local_player_pubg: 'Yusuf Kaya',
  local_player_fc: 'Mert Demir',
  local_player_ff: 'Sara Nasser',
};
const meTab: Record<Locale, string> = { en: 'Me', ar: 'أنا', tr: 'Profilim' };
const communityTab: Record<Locale, string> = { en: 'Community', ar: 'المجتمع', tr: 'Topluluk' };
const messagesTab: Record<Locale, string> = { en: 'Messages', ar: 'الرسائل', tr: 'Mesajlar' };
const browserLocale: Record<Locale, string> = { en: 'en-US', ar: 'ar-SA', tr: 'tr-TR' };

test.describe.configure({ mode: 'serial' });

test('capture ui-simplify screenshots', async ({ browser }) => {
  test.setTimeout(900_000);
  mkdirSync(outDir, { recursive: true });
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  const shot = async (page: Page, item: string, name: string, locale: Locale, fullPage = false) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, `${item}-${name}-${locale}-${phase}.png`), animations: 'disabled', fullPage });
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
  const comment = (token: string, postId: string, content: string) =>
    api('POST', `/api/community/posts/${postId}/comments`, token, { clientId: randomUUID(), content });

  try {
    let layla = await login('buyer1@local.le3eb.invalid');
    let omar = await login('buyer2@local.le3eb.invalid');
    const yusuf = await login('pubg@local.le3eb.invalid');
    const sara = await login('freefire@local.le3eb.invalid');
    const admin = await login('admin@local.le3eb.invalid');
    const moderator = await login('content-admin@local.le3eb.invalid');

    // Community content.
    await createPost(sara, 'Looking for a duo partner for Free Fire this weekend.', 'freefire');
    const omarPost = await createPost(omar, 'Anyone up for ranked tonight? Need two more for the squad.', 'pubg');
    await comment(sara, omarPost.id, 'Count me in, I can play after 9.');
    await comment(yusuf, omarPost.id, 'Me too, see you in the lobby.');
    const restored = await createPost(layla, 'Tournament highlight from last night', 'pubg', true);
    const removed = await createPost(layla, 'Join my clan, link in bio', 'pubg');
    await createPost(yusuf, 'New season starts Friday. Who is in?', 'pubg');
    await api('POST', `/api/admin/moderation/posts/${restored.id}/takedown`, moderator, { reasonCode: 'NSFW', supportNote: 'Pending review of uploaded media.' });
    await api('POST', '/api/community/appeals', layla, { targetType: 'COMMUNITY_POST', targetId: restored.id, reason: 'This is a clean gameplay highlight.' });
    const queue = await api('GET', '/api/admin/moderation/appeals?status=PENDING', moderator) as { items: Array<{ id: string; targetId: string }> };
    const appeal = queue.items.find(item => item.targetId === restored.id)!;
    await api('POST', `/api/admin/moderation/appeals/${appeal.id}/decision`, moderator, { decision: 'APPROVE_RESTORE', note: 'Gameplay clip confirmed compliant.' });
    await api('POST', `/api/admin/moderation/posts/${removed.id}/takedown`, moderator, { reasonCode: 'SPAM', supportNote: 'External promo links are not allowed.' });

    // Support tickets.
    await api('POST', '/api/tickets', layla, { subject: 'ORDER', body: 'The companion did not join the match we booked.' });
    const ticket = await api('POST', '/api/tickets', layla, { subject: 'RECHARGE', body: 'I paid for 500 coins but they did not arrive.' }) as { id: string };
    await api('POST', `/api/admin/tickets/${ticket.id}/reply`, admin, { body: 'We found the payment. The coins have been added to your wallet.' });
    await api('POST', `/api/tickets/${ticket.id}/replies`, layla, { body: 'Thanks, I can see them now.' });
    await api('POST', `/api/admin/tickets/${ticket.id}/resolve`, admin, { note: 'Coins credited.' });

    const mert = await login('fc@local.le3eb.invalid');

    // Normal names, balances, a deleted account (Sara) and a password-less account (Mert).
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      const now = Date.now();
      for (const user of state.users) if (NAMES[user.id]) user.username = NAMES[user.id];
      for (const companion of state.companions) companion.intro = 'Friendly duo partner, available most evenings.';
      // Balances go through the asset ledger so the startup reconciliation accepts them:
      // Layla has 1,000 purchased + 250 gifted; Omar spent 300 purchased coins, then the recharge was refunded (debt 300).
      const ledger = createAssetLedgerService(state, () => {});
      const t = now - 60_000;
      const recharge = (userId: string, id: string, coins: number) => {
        state.rechargeOrders.push({ id, transactionId: 'receipt-' + id, userId, status: 'SUCCESS', coins, amount: coins / 100,
          packageId: 'usd_' + coins / 100, paymentMethod: 'APPLE_PAY', timestamp: t });
        ledger.recordRecharge({ userId, amount: coins, rechargeOrderId: id, description: 'Recharge', timestamp: t });
      };
      recharge('local_buyer_1', 'shot-layla', 1000);
      ledger.recordRewardGrant({ userId: 'local_buyer_1', rewardId: 'shot-reward-layla', amount: 250, linkedRechargeOrderId: 'shot-layla', timestamp: t + 1, description: 'Reward' });
      recharge('local_buyer_2', 'shot-omar', 300);
      state.orders.push({ id: 'shot-order-omar', userId: 'local_buyer_2', companionId: 'local_cp_pubg', serviceName: 'PUBG', quantity: 1, unitPrice: 300,
        totalPrice: 300, status: 'COMPLETED', createdAt: t + 1, settlementDone: true, settlementDiamonds: 300 });
      ledger.recordOrderComplete({ buyerUserId: 'local_buyer_2', companionUserId: 'local_player_pubg', orderId: 'shot-order-omar',
        totalPrice: 300, held: false, settlementDiamonds: 300, timestamp: t + 2 });
      ledger.recordRefundClawback({ userId: 'local_buyer_2', rechargeOrderId: 'shot-omar', amount: 300, description: 'Refund', timestamp: t + 3 });
      state.rechargeOrders.find((order: { id: string }) => order.id === 'shot-omar').status = 'REFUNDED';
      for (const post of state.communityPosts) {
        if (post.userId === 'local_player_ff') Object.assign(post, { content: '', clientId: '', imageMimes: [], accountDeletedAt: now });
        for (const row of post.comments) if (row.userId === 'local_player_ff') Object.assign(row, { content: '', clientId: '', accountDeletedAt: now });
      }
      const fc = state.users.find((user: { id: string }) => user.id === 'local_player_fc');
      delete fc.passwordHash;
      delete fc.password;
      writeFileSync(file, JSON.stringify(state, null, 2));
    });
    layla = await login('buyer1@local.le3eb.invalid');
    omar = await login('buyer2@local.le3eb.invalid');

    const open = async (b: Browser, token: string | null, locale: Locale) => {
      const context = await b.newContext({ viewport: { width: 390, height: 844 }, locale: browserLocale[locale] });
      await context.addInitScript(({ authToken, key, loc }) => {
        if (authToken) localStorage.setItem(key, authToken);
        localStorage.setItem('le3eb_locale', loc);
      }, { authToken: token, key: BUSINESS_TOKEN_KEY, loc: locale });
      const page = await context.newPage();
      page.setDefaultTimeout(30_000);
      await page.goto(app.origin);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      return { context, page };
    };
    const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();
    const goMe = async (page: Page, locale: Locale, target: string) => {
      await button(page, meTab[locale]).click();
      await button(page, target).click();
    };

    for (const locale of LOCALES) {
      const w = welcomeCopy[locale];
      const t = ticketCopy[locale];
      const d = accountDeletionCopy(locale);
      const s = (text: string) => sourceCopy(locale, text);

      // 1. Login, register profile, reset password (signed out).
      {
        const { context, page } = await open(browser, null, locale);
        await button(page, w.login).click();
        await page.getByRole('tab', { name: w.passwordTab }).click();
        await shot(page, '01', 'login', locale);
        await button(page, w.forgotPassword).click();
        await shot(page, '01', 'reset-password', locale);
        await context.close();
      }
      {
        const { context, page } = await open(browser, null, locale);
        const email = `newplayer.${locale}.${phase}@example.com`;
        await button(page, w.register).click();
        await page.getByRole('textbox', { name: w.email }).fill(email);
        await button(page, w.send).click();
        let code = '';
        await expect.poll(() => {
          try {
            const entry = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n')
              .find(line => line.includes('auth_email_code') && line.includes(email));
            code = entry ? JSON.parse(entry).code : '';
          } catch { /* wait for the local mail log */ }
          return code;
        }, { timeout: 15_000 }).toMatch(/^\d{6}$/);
        await page.getByRole('textbox', { name: w.code }).fill(code);
        await button(page, w.verify).click();
        await expect(page.getByRole('heading', { name: w.profile })).toBeVisible();
        await shot(page, '01', 'register-profile', locale);
        await context.close();
      }

      // 2. Password rule (change password) and 3. set password page.
      {
        const { context, page } = await open(browser, layla, locale);
        await goMe(page, locale, s('Settings'));
        await button(page, s('Change Password')).click();
        await page.locator('input[autocomplete="new-password"]').first().fill('Abcdefgh1234567890xyz');
        await shot(page, '02', 'password-rule', locale);
        await context.close();
      }
      {
        const { context, page } = await open(browser, mert, locale);
        await goMe(page, locale, s('Settings'));
        await button(page, s('Set Password')).click();
        await shot(page, '03', 'set-password', locale);
        await context.close();
      }

      // 4. Settings and the community region page.
      {
        const { context, page } = await open(browser, layla, locale);
        await goMe(page, locale, s('Settings'));
        await shot(page, '04', 'settings', locale);
        const regionRow = page.getByRole('button', { name: regionCopy[locale].title });
        if (await regionRow.count()) {
          await regionRow.first().click();
        }
        await shot(page, '04', 'region-page', locale, true);
        await context.close();
      }

      // 6. Wallet, normal and 7. with debt.
      for (const [token, item] of [[layla, '06'], [omar, '07']] as const) {
        const { context, page } = await open(browser, token, locale);
        await button(page, meTab[locale]).click();
        await page.getByRole('button', { name: s('Wallet') }).first().click();
        await page.waitForTimeout(600);
        await shot(page, item, item === '06' ? 'wallet' : 'wallet-debt', locale);
        await context.close();
      }

      // 8. Account deletion page.
      {
        const { context, page } = await open(browser, layla, locale);
        await goMe(page, locale, s('Settings'));
        await button(page, d.title).click();
        await page.waitForTimeout(600);
        await shot(page, '08', 'account-deletion', locale, true);
        await context.close();
      }

      // 8. Account deletion page with a refund debt: one line with a "Contact support" link.
      {
        const { context, page } = await open(browser, omar, locale);
        await goMe(page, locale, s('Settings'));
        await button(page, d.title).click();
        await expect(page.getByRole('alert')).toContainText(d.debt);
        await expect(page.getByRole('button', { name: d.contact })).toBeVisible();
        // Signed amounts keep #53's LtrAmount: the purchased row is an isolated LTR bdi reading "-300", also in Arabic.
        const purchased = page.locator('dl dd').first().locator('bdi[dir="ltr"]');
        await expect(purchased).toHaveText('-300');
        expect(await purchased.evaluate(el => el.textContent)).toBe('-300');
        expect(await purchased.evaluate(el => {
          // Characters must run left to right on screen: '-' first, then 3, 0, 0.
          const text = el.firstChild!; const xs: number[] = [];
          for (let i = 0; i < (text.textContent ?? '').length; i++) {
            const range = document.createRange(); range.setStart(text, i); range.setEnd(text, i + 1);
            xs.push(range.getBoundingClientRect().left);
          }
          return xs.every((x, i) => i === 0 || x > xs[i - 1]);
        })).toBe(true);
        await shot(page, '08', 'account-deletion-debt', locale, true);
        await context.close();
      }

      // 9/13/14/15. Community feed as Layla (author of the restored and the removed post).
      {
        const { context, page } = await open(browser, layla, locale);
        await button(page, communityTab[locale]).click();
        await expect(page.getByText('New season starts Friday. Who is in?')).toBeVisible();
        await shot(page, '15', 'community-header', locale);
        await shot(page, '09', 'community-feed', locale, true);
        await shot(page, '13', 'author-feed', locale, true);
        const restoredPost = page.locator('article').filter({ hasText: 'Tournament highlight from last night' }).first();
        await restoredPost.scrollIntoViewIfNeeded();
        await shot(page, '14', 'restored-post', locale);
        await page.getByText('Anyone up for ranked tonight? Need two more for the squad.').first().click();
        await expect(page.getByText('Me too, see you in the lobby.')).toBeVisible();
        await shot(page, '09', 'post-comments', locale, true);
        await context.close();
      }

      // 10/11. Feedback list and resolved ticket detail.
      {
        const { context, page } = await open(browser, layla, locale);
        await goMe(page, locale, s('Feedback'));
        await page.getByRole('tab', { name: t.myTicketsTab }).click();
        await expect(page.getByText('I paid for 500 coins but they did not arrive.')).toBeVisible();
        await shot(page, '10', 'feedback-list', locale);
        await page.getByText('I paid for 500 coins but they did not arrive.').click();
        await expect(page.getByText('Thanks, I can see them now.')).toBeVisible();
        await shot(page, '11', 'ticket-detail', locale, true);
        await context.close();
      }

      // 12/13. Notification center, system tab; open the removal notice when there is one.
      {
        const { context, page } = await open(browser, layla, locale);
        await button(page, messagesTab[locale]).click();
        await page.getByRole('button', { name: s('Notifications') }).first().click();
        await button(page, locale === 'ar' ? 'النظام' : s('System')).click();
        await page.waitForTimeout(600);
        await shot(page, '12', 'system-notifications', locale);
        await shot(page, '13', 'system-notifications', locale);
        const removal = page.getByRole('button').filter({ hasText: 'Join my clan, link in bio' });
        if (await removal.count()) {
          await removal.first().click();
        } else {
          await page.goto(app.origin);
          await button(page, communityTab[locale]).click();
          await page.getByText('Join my clan, link in bio').first().click();
        }
        await page.waitForTimeout(600);
        await shot(page, '13', 'removed-post-detail', locale, true);
        await context.close();
      }
    }
  } finally {
    await app.stop();
  }
});
