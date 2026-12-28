import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { DEMO_BUYER, LEGACY_ADMIN, expect, test } from '../helpers/legacyE2e';

const email = 'card2-avatar@local.invalid';
const password = 'card2-local-test-only';
const name = 'Card 2 Avatar Player';

const signIn = ({ key, token }: { key: string; token: string }) => {
  localStorage.setItem('le3eb_locale', 'en');
  localStorage.setItem(key, token);
};

test('avatar upload, fallback and persisted companion image', async ({ app, browser, baseURL, page, request }, info) => {
  // The page shows the companion to the demo buyer: the home list hides a companion's own card.
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.setViewportSize({ width: 1280, height: 1080 });
  // Home card avatar; on the detail page, the hero image. Both use the companion name as alt text.
  const companionImage = page.getByRole('img', { name, exact: true });
  const detail = page.getByRole('heading', { name, exact: true, level: 1 });
  // Second pass: the same checks after a server restart, which must keep all data.
  for (const restartCheck of [false, true]) {
  if (restartCheck) {
    await page.unroute('**/api/uploads/avatar/**');
    await app.restart();
  }
  if (!restartCheck) {
    const registration = await request.post('/api/auth/register', { data: { nationality: 'SA', email, password, username: name } });
    expect(registration.status()).toBe(201);
  }
  const login = await request.post('/api/auth/login', { data: { email, password } });
  expect(login.ok()).toBeTruthy();
  const { token } = await login.json();
  const headers = { Authorization: `Bearer ${token}` };
  const buyerLogin = await request.post('/api/auth/login', { data: DEMO_BUYER });
  expect(buyerLogin.ok()).toBeTruthy();
  const buyerToken = (await buyerLogin.json()).token as string;
  if (!restartCheck) {
    const apply = await request.post('/api/companions/apply', {
      headers, data: { gameName: 'PUBG Mobile', intro: 'Local avatar acceptance test', hourlyRate: 7 },
    });
    expect(apply.status()).toBe(201);
    const admin = await request.post('/api/auth/login', { data: { email: LEGACY_ADMIN.email, password: LEGACY_ADMIN.password } });
    expect(admin.ok()).toBeTruthy();
    const approved = await request.post(`/api/admin/companions/${(await apply.json()).id}/review`, {
      headers: { Authorization: `Bearer ${(await admin.json()).token}` }, data: { action: 'APPROVE' },
    });
    expect(approved.ok()).toBeTruthy();
    expect((await request.patch(`/api/companions/${(await apply.json()).id}/availability`, {
      headers, data: { availability: 'ONLINE' },
    })).ok()).toBeTruthy();
    const unsignedCommit = await request.post('/api/uploads/commit', { data: { purpose: 'avatar' } });
    expect(unsignedCommit.status()).toBe(401);

    await page.addInitScript(signIn, { key: BUSINESS_TOKEN_KEY, token: buyerToken });
    await page.goto('/');
    await expect(companionImage).toHaveAttribute('src', '/default-companion.svg');
    await page.screenshot({ path: info.outputPath('default-avatar.png'), fullPage: true });
    await page.getByRole('button', { name: 'Me', exact: true }).click();

    // The companion uploads an avatar from Me > Settings > Edit Profile.
    const companionContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 1080 } });
    try {
      const own = await companionContext.newPage();
      await own.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
      await own.addInitScript(signIn, { key: BUSINESS_TOKEN_KEY, token });
      await own.goto('/');
      await own.getByRole('button', { name: 'Me', exact: true }).click();
      await own.getByRole('button', { name: 'Settings', exact: true }).click();
      await own.getByRole('button', { name: 'Edit Profile', exact: true }).click();
      // There is no separate upload button: the avatar itself is the picker.
      await expect(own.getByRole('button', { name: /Upload avatar/i })).toHaveCount(0);
      await own.getByLabel('Change avatar').setInputFiles('client/public/game-fc.jpg');
      await expect(own.getByText('Avatar updated.')).toBeVisible();
      await expect(own.getByRole('img', { name: 'Avatar', exact: true })).toHaveAttribute('src', /^\/api\/uploads\/avatar\//);
    } finally {
      await companionContext.close();
    }
  }

  if (restartCheck) await page.goto('/');
  // Going back to Home reloads the companion list without a full page load.
  else await page.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(companionImage).toHaveAttribute('src', /^\/api\/uploads\/avatar\//);
  await expect.poll(() => companionImage.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const avatarUrl = (await companionImage.getAttribute('src'))!;
  await page.screenshot({ path: info.outputPath('uploaded-avatar.png'), fullPage: true });
  await page.getByRole('heading', { name, exact: true }).click();
  await expect(detail).toBeVisible();
  await expect(companionImage).toHaveAttribute('src', avatarUrl);
  await expect.poll(() => companionImage.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath('companion-detail.png'), fullPage: true });

  // When the stored avatar cannot load, the card falls back to the default avatar.
  await page.route('**/api/uploads/avatar/**', route => route.abort());
  await page.goto('/');
  await expect(companionImage).toHaveAttribute('src', '/default-companion.svg');
  await expect.poll(() => companionImage.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
});
