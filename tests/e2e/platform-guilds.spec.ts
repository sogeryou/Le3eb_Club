import { test, expect } from '@playwright/test';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { messages } from '../../client/i18n/messages';
import { isolatedApp } from '../helpers/isolatedApp';

test('super admin appoints a guild owner and only players and owners see the guild entry', async ({ browser, request }, info) => {
  test.setTimeout(90000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 50000 });
  const open = async (name: string, admin = false) => {
    const login = await request.post(app.origin + '/api/auth/login', {
      data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    });
    const page = await browser.newPage({ viewport: admin ? { width: 1280, height: 900 } : { width: 390, height: 844 } });
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
    await page.addInitScript(({ token, key, ui }) => {
      localStorage.setItem(key, token);
      localStorage.setItem('le3eb_locale', 'en');
      localStorage.setItem('le3eb_admin_locale', 'zh');
      sessionStorage.setItem(ui, '1');
    }, { token: (await login.json()).token, key: BUSINESS_TOKEN_KEY, ui: BUSINESS_UI_AUTH_KEY });
    await page.goto(app.origin + (admin ? '/admin#agencies' : ''));
    if (!admin) await page.getByRole('button', { name: 'Me', exact: true }).first().click();
    return page;
  };
  try {
    const admin = await open('admin', true);
    const panel = admin.locator('[data-admin-agencies]');
    await panel.getByText('平台创建公会', { exact: true }).click();
    await panel.getByLabel('公会名称', { exact: true }).fill('Falcon Club');
    await panel.getByLabel('指定会长的用户 ID').fill('local_buyer_1');
    await panel.getByText('核对会长', { exact: true }).click();
    await expect(panel).toContainText('[LOCAL] Buyer 1');
    await admin.screenshot({ path: info.outputPath('appoint.png') });
    await panel.getByText('确认创建并任命会长', { exact: true }).click();
    await expect(panel).toContainText('公会已创建');
    await expect(panel).toContainText('Falcon Club');
    await admin.close();
    for (const name of ['buyer2', 'buyer1', 'pubg']) {
      const page = await open(name);
      const link = page.getByRole('button', { name: messages.en['agency.center'], exact: true });
      if (name === 'buyer2') {
        await expect(page.getByText('Become a Player', { exact: true }).first()).toBeVisible();
        await expect(link).toHaveCount(0);
      } else {
        await link.click();
        const agency = page.locator('[data-agency-page]');
        if (name === 'buyer1') await expect(agency).toContainText('Falcon Club');
        else await expect(agency.getByRole('button', { name: messages.en['agency.join'] })).toBeVisible();
        await expect(agency.getByRole('button', { name: messages.en['agency.create'] })).toHaveCount(0);
      }
      await page.screenshot({ path: info.outputPath(name + '.png'), fullPage: true });
      await page.close();
    }
  } finally { await app.stop(); }
});
