import { afterEach, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it('bounds retries when an object store keeps listing deleted avatar keys', async () => {
  let lists = 0;
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    res.setHeader('Content-Type', 'application/xml');
    if (req.method === 'GET') {
      expect(url.searchParams.get('prefix')).toBe('uploads/owner/avatars/');
      if (++lists > 10) { res.statusCode = 503; res.end('<Error><Code>Unavailable</Code></Error>'); return; }
      res.end('<ListBucketResult><Contents><Key>uploads/owner/avatars/a.png</Key></Contents></ListBucketResult>');
    } else {
      res.end('<DeleteResult><Deleted><Key>uploads/owner/avatars/a.png</Key></Deleted></DeleteResult>');
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  vi.stubEnv('S3_ENDPOINT', `http://127.0.0.1:${address.port}`);
  vi.stubEnv('S3_BUCKET', 'isolated-avatar-fixture');
  vi.stubEnv('S3_ACCESS_KEY_ID', 'isolated-fixture-key');
  vi.stubEnv('S3_SECRET_ACCESS_KEY', 'isolated-fixture-secret');
  vi.stubEnv('S3_FORCE_PATH_STYLE', 'true');
  vi.stubEnv('AWS_MAX_ATTEMPTS', '1');
  vi.resetModules();
  try {
    const { S3ObjectStore } = await import('../../backend/storage/objectStore.js');
    const store = new S3ObjectStore();
    await expect(store.deleteAccountAvatars('owner')).rejects.toThrow();
    expect(lists).toBeLessThanOrEqual(10);
    await expect(store.deleteAccountAvatars('../another-owner')).rejects.toThrow('Invalid avatar owner');
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
