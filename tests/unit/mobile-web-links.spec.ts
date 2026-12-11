import { afterEach, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('../../mobile/node_modules/expo-web-browser', () => ({ openBrowserAsync: f.open }));
vi.mock('../../mobile/src/lib/runtime', () => ({ api: { origin: 'http://localhost:3000' } }));
import { openWebPath } from '../../mobile/src/lib/web-links';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('opens public /privacy, /terms and / website paths with no appended tokens', async () => {
  vi.stubGlobal('__DEV__', false);
  vi.stubEnv('EXPO_PUBLIC_WEB_URL', 'https://web.fixture.invalid');
  for (const path of ['/privacy', '/terms', '/'] as const) {
    await openWebPath(path);
    expect(f.open).toHaveBeenLastCalledWith('https://web.fixture.invalid' + path);
  }
});

it('fails closed in release when EXPO_PUBLIC_WEB_URL is absent', async () => {
  vi.stubGlobal('__DEV__', false);
  vi.stubEnv('EXPO_PUBLIC_WEB_URL', '');
  await expect(openWebPath('/privacy')).rejects.toThrow('MOBILE_WEB_UNAVAILABLE');
  await expect(openWebPath('/terms')).rejects.toThrow('MOBILE_WEB_UNAVAILABLE');
  expect(f.open).not.toHaveBeenCalled();
});
