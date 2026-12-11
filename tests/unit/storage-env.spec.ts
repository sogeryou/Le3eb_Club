import { afterEach, expect, it, vi } from 'vitest';
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
it.each(['true', 'false'])('parses S3 path style %s as a boolean without truthy-string coercion', async value => {
  vi.resetModules(); vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('STAGING_MODE', 'false'); vi.stubEnv('S3_FORCE_PATH_STYLE', value);
  const { loadEnv } = await import('../../backend/config/env.js');
  expect(loadEnv().S3_FORCE_PATH_STYLE).toBe(value === 'true');
  expect(loadEnv().STORAGE_BACKUP_ENABLED).toBe('false');
  expect(loadEnv().S3_BUCKET_VISIBILITY).toBe('unknown');
});

it.each(['1', '0', 'TRUE', 'FALSE', ''])('rejects a non-canonical S3 path style value %j before deployment', async value => {
  vi.resetModules(); vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('STAGING_MODE', 'false'); vi.stubEnv('S3_FORCE_PATH_STYLE', value);
  const { loadEnv } = await import('../../backend/config/env.js');
  expect(() => loadEnv()).toThrow(/S3_FORCE_PATH_STYLE/);
});
