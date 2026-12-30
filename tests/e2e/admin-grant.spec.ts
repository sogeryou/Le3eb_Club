import { expect, test, type Page } from '@playwright/test';
import { adminGrantApp } from '../helpers/adminGrantApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { supportCopy } from '../../admin/supportCopy';

test('super admin reviews and grants support, then the new admin signs in with a password', async ({ browser, request }, testInfo) => {
  test.setTimeout(120_000);
  const app = await adminGrantApp(true);
  const mailbox = 'buyer1@local.le3eb.invalid';
  const login = async (page: Page, email: string, hash = '') => {
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
    await page.addInitScript(() => localStorage.setItem('le3eb_locale', 'en'));
    await page.goto(app.origin + '/admin' + hash);
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill(LOCAL_SEED_PASSWORD);
    await page.getByRole('button', { name: /^(登录|Login)$/, exact: true }).click();
  };
  const owner = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1280, height: 900 } });
  const support = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
  try {
    const buyer = await request.post(app.origin + '/api/auth/login', {
      data: { email: 'buyer2@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    });
    const ticket = await request.post(app.origin + '/api/tickets', {
      headers: { Authorization: 'Bearer ' + (await buyer.json()).token },
      data: { subject: 'ORDER', body: 'Please check this order' },
    });
    expect(ticket.status()).toBe(201);
    await login(owner, 'admin@local.le3eb.invalid', '#users');
    const dialog = owner.getByRole('dialog');
    const button = (name: string) => dialog.getByRole('button', { name, exact: true });
    const start = owner.getByRole('button', { name: '新增管理员' });
    await start.click();
    const find = async (email: string) => {
      await dialog.getByLabel('注册邮箱').fill(email);
      await button('查找账号').click();
    };
    await find('passwordless@local.le3eb.invalid');
    await expect(dialog.getByRole('alert')).toContainText('设置密码');
    await find(mailbox);
    await expect(dialog.getByRole('radio')).toHaveCount(4);
    await expect(button('核对权限')).toBeDisabled();
    await dialog.getByRole('radio', { name: /客服/ }).check();
    await owner.screenshot({ path: testInfo.outputPath('choose.png') });
    await button('核对权限').click();
    await expect(dialog).toContainText(mailbox);
    await expect(dialog).toContainText('仅可查看、回复和处理客服工单');
    await owner.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await owner.setViewportSize({ width: 390, height: 844 });
    await start.click();
    await find(mailbox);
    await dialog.getByRole('radio', { name: /客服/ }).check();
    await button('核对权限').click();
    await expect(dialog).toContainText('所有设备都会退出登录');
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await owner.screenshot({ path: testInfo.outputPath('review.png') });
    await button('确认开通').click();
    await expect(dialog).toContainText('管理员权限已开通');
    await owner.screenshot({ path: testInfo.outputPath('granted.png') });
    await owner.keyboard.press('Escape');
    await owner.setViewportSize({ width: 1280, height: 900 });
    await expect(owner.locator('[data-user-row="local_buyer_1"]')).toContainText('客服');

    await login(support, mailbox);
    const tickets = support.locator('[data-admin-tickets]');
    await tickets.locator('[data-ticket]').click();
    await expect(support.getByRole('navigation').getByRole('button')).toHaveCount(1);
    const detail = tickets.locator('[data-ticket-detail]');
    const t = supportCopy.en.tickets;
    await detail.getByRole('button', { name: t.assignMe, exact: true }).click();
    await expect(detail).toContainText('local_buyer_1');
    await detail.getByRole('textbox', { name: t.reply }).fill('Checking your order now.');
    await detail.getByRole('button', { name: t.send, exact: true }).click();
    await expect(detail.locator('[data-ticket-thread] li')).toHaveCount(1);
    await support.screenshot({ path: testInfo.outputPath('reply.png') });
  } finally {
    await owner.close();
    await support.close();
    await app.stop();
  }
});
