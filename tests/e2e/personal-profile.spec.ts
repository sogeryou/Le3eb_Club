import { expect, test } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

test.use({ channel: 'chrome' });

test('edits the personal homepage, manages Playlinks and hides Album for owners and visitors', async ({ page, browser }) => {
  const app = await isolatedApp();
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
    await page.getByRole('combobox', { name: 'Country / Region' }).selectOption('SA');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await expect(page.getByText(/album/i)).toHaveCount(0);
    await page.getByRole('button', { name: 'Manage Playlinks' }).click();
    await page.getByRole('button', { name: 'Add First Playlink' }).click();
    await page.getByRole('button', { name: 'PUBG Mobile', exact: true }).click();
    await page.getByRole('textbox', { name: /Game Nickname/ }).fill('SamiSquad');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('SamiSquad', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Edit Playlink' }).click();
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
    await expect(page.getByRole('combobox', { name: 'Country / Region' })).toHaveValue('SA');
  } finally {
    await visitorContext.close();
    await app.stop();
  }
});
