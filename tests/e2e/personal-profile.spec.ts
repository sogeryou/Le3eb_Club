import { GAME_CATALOG } from '../../shared/games';
import { expectGameCovers } from '../helpers/gameCovers';
import { expect, test } from '@playwright/test';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

test('edits the personal homepage, manages Playlinks and hides Album for owners and visitors', async ({ page, browser }) => {
  const app = await isolatedApp({ client: true });
  const visitorContext = await browser.newContext({ viewport: { width: 320, height: 709 } });
  try {
    async function login(email: string) {
      const response = await page.request.post(app.origin + '/api/auth/login', {
        data: { email, password: LOCAL_SEED_PASSWORD },
      });
      expect(response.ok()).toBe(true);
      return (await response.json()).token as string;
    }
    const initialize = ({ key, token, locale }: { key: string; token: string; locale: string }) => {
      localStorage.setItem(key, token);
      localStorage.setItem('le3eb_locale', locale);
    };
    const owner = await login('pubg@local.le3eb.invalid');
    const buyer = await login('buyer1@local.le3eb.invalid');
    await page.addInitScript(initialize, { key: BUSINESS_TOKEN_KEY, token: owner, locale: 'en' });
    await page.goto(app.origin);
    await page.getByRole('button', { name: 'Me', exact: true }).click();
    await page.getByRole('button', { name: 'My profile' }).click();
    await expect(page.getByRole('button', { name: 'Edit Profile' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Chat', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Album', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit Profile' }).click();
    await page.getByRole('textbox', { name: 'Nickname' }).fill('Sami QA');
    await page.getByRole('textbox', { name: 'Bio' }).fill('Squad tactics and rotations');
    // Birthday and country are each one row that opens a bottom sheet; gender stays read-only.
    await expect(page.getByRole('combobox')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Birthday/ })).toContainText('Select Date');
    await page.getByRole('button', { name: /^Country \/ Region/ }).click();
    const countries = page.getByRole('dialog', { name: 'Country / Region' });
    await countries.getByRole('option', { name: 'Egypt', exact: true }).click();
    await countries.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Country \/ Region/ })).not.toContainText('Egypt');
    await page.getByRole('button', { name: /^Country \/ Region/ }).click();
    const saudi = countries.getByRole('option', { name: 'Saudi Arabia', exact: true });
    await saudi.click();
    await expect(saudi).toHaveAttribute('aria-selected', 'true');
    await countries.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(countries).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Country \/ Region/ })).toContainText('Saudi Arabia');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await expect(page.getByText(/album/i)).toHaveCount(0);
    await page.getByRole('button', { name: 'Manage Playlinks' }).click();
    await page.getByRole('button', { name: 'Add First Playlink' }).click();
    await expect(page.getByRole('slider')).toBeVisible();
    await expect(page.locator('svg.lucide-star')).toHaveCount(0);
    await expectGameCovers(page.locator('section[id^="letter-"]'));
    await page.getByRole('searchbox').fill('pubg');
    await page.getByRole('button', { name: 'PUBG Mobile', exact: true }).click();
    await expect(page.locator('#playlink-platform')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await page.locator('#playlink-rank').selectOption('Conqueror');
    await page.locator('#playlink-role').selectOption('Support');
    // Play style is typed, not picked, and stops at 20 characters without cutting an emoji in half.
    await expect(page.locator('select#playlink-style')).toHaveCount(0);
    const style = page.getByPlaceholder('Enter play style');
    await style.fill('Calm shot-caller who never tilts');
    await expect(style).toHaveValue('Calm shot-caller who');
    await style.fill('abcdefghijklmnopqrs👨‍👩‍👧‍👦');
    await expect(style).toHaveValue('abcdefghijklmnopqrs');
    await style.fill('  Rush   B 🔥 ');
    await page.getByRole('textbox', { name: /Game Nickname/ }).fill('SamiSquad');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('SamiSquad', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Add Playlink', exact: true }).click();
    const added = page.getByRole('button', { name: 'PUBG Mobile', exact: true });
    await expect(added).toContainText('Added');
    await added.click();
    await expect(page.locator('#playlink-rank')).toHaveValue('Conqueror');
    await expect(page.locator('#playlink-nickname')).toHaveValue('SamiSquad');
    // The server tidied the spaces before saving; the page shows what was saved.
    await expect(page.locator('#playlink-style')).toHaveValue('Rush B 🔥');
    await page.getByRole('textbox', { name: /Game Nickname/ }).fill('Sami Squad Two');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Sami Squad Two', { exact: true })).toBeVisible();

    const visitor = await visitorContext.newPage();
    await visitor.addInitScript(initialize, { key: BUSINESS_TOKEN_KEY, token: buyer, locale: 'ar' });
    await visitor.goto(app.origin);
    await visitor.getByRole('heading', { name: 'Sami QA', exact: true }).click();
    await expect(visitor.getByText('Squad tactics and rotations', { exact: true })).toBeVisible();
    await expect(visitor.getByText('متصل', { exact: true })).toBeVisible({ timeout: 1500 });
    await expect(visitor.getByRole('button', { name: 'الألبوم', exact: true })).toHaveCount(0);
    await expect(visitor.getByRole('button', { name: 'تعديل الملف الشخصي' })).toHaveCount(0);
    await visitor.getByRole('button', { name: 'روابط اللعب', exact: true }).click();
    await visitor.getByRole('button', { name: /Sami Squad Two/i }).click();
    await expect(visitor.getByRole('button', { name: 'إغلاق', exact: true })).toBeVisible();
    // The typed play style is shown as written, under its Arabic caption.
    const styleRow = visitor.locator('#pl-card-pubg dl > div').filter({ hasText: 'أسلوب اللعب' });
    await expect(styleRow.locator('dd')).toHaveText('Rush B 🔥');
    await expectGameCovers(visitor.locator('#pl-card-pubg'), GAME_CATALOG.filter(game => game.id === 'pubg'));
    const coverTitle = visitor.getByRole('dialog').getByRole('heading', { name: 'PUBG Mobile' });
    const rightInset = await coverTitle.evaluate(heading => {
      const cover = heading.parentElement!.parentElement!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(heading);
      return cover.right - range.getBoundingClientRect().right;
    });
    expect(rightInset).toBeCloseTo(24, 0);

    await page.getByRole('button', { name: 'Delete Playlink', exact: true }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('No Playlinks Found', { exact: true })).toBeVisible();
    await visitor.reload();
    await visitor.getByRole('heading', { name: 'Sami QA', exact: true }).click();
    await visitor.getByRole('button', { name: 'روابط اللعب', exact: true }).click();
    await expect(visitor.getByText('لا توجد روابط لعب', { exact: true })).toBeVisible();

    await page.reload();
    await page.getByRole('button', { name: 'Me', exact: true }).click();
    await page.getByRole('button', { name: 'My profile' }).click();
    await page.getByRole('button', { name: 'Edit Profile' }).click();
    await expect(page.getByRole('textbox', { name: 'Nickname' })).toHaveValue('Sami QA');
    await expect(page.getByRole('textbox', { name: 'Bio' })).toHaveValue('Squad tactics and rotations');
    await expect(page.getByRole('button', { name: /^Country \/ Region/ })).toContainText('Saudi Arabia');
  } finally {
    await visitorContext.close();
    await app.stop();
  }
});

test('legacy choices stay private until explicitly replaced, including RTL editing', async ({ page }) => {
  const app = await isolatedApp({ client: true });
  try {
    const login = await page.request.post(app.origin + '/api/auth/login', {
      data: { email: 'pubg@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    });
    const token = (await login.json()).token;
    const state = app.state();
    const account = state.users.find((row: { id: string }) => row.id === 'local_player_pubg');
    const card = { id: 'pubg', gameName: 'PUBG Mobile', nickname: 'Nova', posterUrl: '/game-pubg.jpg', rank: 'Iron', platform: 'Mobile', server: 'Europe' };
    account.playlinks = [card];
    await app.restart({}, async () => {
      const { writeFile } = await import('node:fs/promises');
      await writeFile(app.root + '/backend/data/storage.json', JSON.stringify(state));
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(({ key, token }) => {
      localStorage.setItem(key, token);
      localStorage.setItem('le3eb_locale', 'ar');
    }, { key: BUSINESS_TOKEN_KEY, token });
    await page.goto(app.origin);
    await page.getByRole('button', { name: 'أنا', exact: true }).click();
    await page.getByRole('button', { name: 'ملفي الشخصي', exact: true }).click();
    await page.getByRole('button', { name: 'روابط اللعب', exact: true }).click();
    const preview = page.getByRole('button', { name: /Nova/ });
    await expect(preview).toContainText('أوروبا');
    await expect(preview).not.toContainText(/Iron|حديدي|Mobile.*Mobile|جوال/);
    await page.getByRole('button', { name: 'إدارة روابط اللعب' }).click();
    await page.getByRole('button', { name: 'تعديل رابط اللعب' }).click();
    await expect(page.getByRole('alert')).toContainText('يرجى الاختيار');
    await expect(page.locator('#playlink-rank')).toHaveValue('');
    await expect(page.locator('#playlink-server')).toHaveValue('Europe');
    await expect(page.locator('#playlink-platform')).toHaveCount(0);
    expect(app.state().users.find((row: { id: string }) => row.id === account.id).playlinks).toEqual([card]);
  } finally {
    await app.stop();
  }
});

test('the birthday can be changed, and the server decides which dates are allowed, in English, Arabic and Turkish at 360px', async ({ browser, request }) => {
  test.setTimeout(180_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
  try {
    const refusedCopy = {
      en: 'Enter a valid date of birth. You must be at least 18.',
      ar: 'أدخل تاريخ ميلاد صالحًا. يجب ألا يقل عمرك عن 18 عامًا.',
      tr: 'Geçerli bir doğum tarihi girin. En az 18 yaşında olmalısınız.',
    };
    for (const [locale, account] of [['en', 'buyer1'], ['ar', 'buyer2'], ['tr', 'fc']] as const) {
      const s = (text: string, arabic?: string) => sourceCopy(locale, text, arabic);
      const login = await request.post(app.origin + '/api/auth/login', { data: { email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
      const token = (await login.json()).token as string;
      const saved = async () => (await (await request.get(app.origin + '/api/profile/me', { headers: { Authorization: 'Bearer ' + token } })).json()).birthDate;
      const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
      contexts.push(context);
      await context.addInitScript(({ key, token, locale }) => {
        localStorage.setItem(key, token);
        localStorage.setItem('le3eb_locale', locale);
      }, { key: BUSINESS_TOKEN_KEY, token, locale });
      const page = await context.newPage();
      const editor = async () => {
        await page.goto(app.origin);
        await page.getByRole('button', { name: { en: 'Me', ar: 'أنا', tr: 'Profilim' }[locale], exact: true }).click();
        // In Turkish the tab and the profile row share one name; the row is the one inside the page.
        await page.getByRole('main').getByRole('button', { name: s('My profile', 'ملفي الشخصي') }).click();
        // Your own page shows your status, companion or not: the same one as on the Me tab.
        const presence = page.locator('[data-presence]');
        await expect(presence).toBeVisible();
        if (account !== 'fc') await expect(presence).toHaveText(s('Offline', 'غير متصل'));
        await page.getByRole('button', { name: s('Edit Profile', 'تعديل الملف الشخصي') }).click();
      };
      await editor();
      const birthdayName = s('Birthday', 'تاريخ الميلاد');
      const birthday = page.getByRole('button', { name: new RegExp('^' + birthdayName) });
      const save = page.getByRole('button', { name: s('Save', 'حفظ'), exact: true });
      const wheel = page.getByRole('dialog', { name: birthdayName, exact: true });
      const columns = wheel.locator('div.snap-y');
      const picked = wheel.locator('[data-selected="true"]');
      const confirm = wheel.getByRole('button', { name: s('Confirm', 'تأكيد'), exact: true });
      // The seed account has no birthday yet. The wheel opens on the latest year that can make someone 18.
      await expect(birthday).toContainText(s('Select Date', 'اختر التاريخ'));
      await expect(save).toBeDisabled();
      await birthday.click();
      await expect(picked).toHaveCount(3);
      const latestYear = Number(await picked.first().textContent());
      expect(new Date().getFullYear() - latestYear).toBe(18);
      await expect(columns.first().locator('> div').first()).toHaveText(String(latestYear));

      // 31 December of that year: not 18 yet (except on the one day a year it is). The page does not
      // judge the date; the server refuses it and the page explains why, beside the field.
      await columns.nth(1).locator('> div').nth(11).click();
      await columns.nth(2).getByText('31', { exact: true }).click();
      await expect(picked.last()).toHaveText('31');
      await confirm.click();
      await expect(wheel).toBeHidden();
      await expect(birthday).toContainText(String(latestYear));
      const adultBy = new Date();
      adultBy.setUTCFullYear(adultBy.getUTCFullYear() - 18);
      if (`${latestYear}-12-31` > adultBy.toISOString().slice(0, 10)) {
        const refused = page.waitForResponse(response => response.url().endsWith('/api/profile/me') && response.request().method() === 'PATCH');
        await save.click();
        expect((await refused).status()).toBe(422);
        expect((await (await refused).json()).error.code).toBe('PROFILE_BIRTHDATE_INVALID');
        await expect(page.getByRole('alert').filter({ hasText: refusedCopy[locale] })).toBeVisible();
        await expect(birthday).toHaveAttribute('aria-invalid', 'true');
        await expect(page.getByText(/PROFILE_BIRTHDATE_INVALID/)).toHaveCount(0);
        await expect(page.getByText(s('Could not save your changes. Try again.', 'تعذر حفظ التغييرات. حاول مجددًا.'))).toHaveCount(0);
        expect(await saved()).toBeNull();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        // The refused date is still in the form, ready to be corrected.
        await expect(save).toBeEnabled();
      }

      // 9 March 1995 is fine: picking it clears the message, and saving stores it.
      await birthday.click();
      await columns.first().getByText('1995', { exact: true }).click();
      await columns.nth(1).locator('> div').nth(2).click();
      await columns.nth(2).getByText('09', { exact: true }).click();
      await expect(picked.first()).toHaveText('1995');
      await expect(picked.last()).toHaveText('09');
      await confirm.click();
      await expect(page.getByText(refusedCopy[locale])).toHaveCount(0);
      await expect(birthday).toHaveAttribute('aria-invalid', 'false');
      const stored = page.waitForResponse(response => response.url().endsWith('/api/profile/me') && response.request().method() === 'PATCH');
      await save.click();
      expect((await stored).request().postDataJSON()).toEqual({ birthDate: '1995-03-09' });
      expect((await stored).ok()).toBeTruthy();
      await expect(save).toBeDisabled();
      expect(await saved()).toBe('1995-03-09');

      // It is still there after a reload, and the wheel reopens on it.
      await editor();
      await expect(birthday).toContainText(/1995|١٩٩٥/);
      await birthday.click();
      await expect(picked.first()).toHaveText('1995');
      await expect(picked.last()).toHaveText('09');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await app.stop();
  }
});
