import { createServer } from 'node:http';
import { expect, it } from 'vitest';
import { isolatedApp } from '../helpers/isolatedApp.js';

it('returns 503 for a failing configured object store while liveness stays healthy', async () => {
  let available = false;
  const storage = createServer((_request, response) => {
    response.writeHead(available ? 200 : 403).end();
  });
  await new Promise<void>(resolve => storage.listen(0, '127.0.0.1', resolve));
  const address = storage.address();
  if (!address || typeof address === 'string') throw new Error('Missing object storage fixture address');

  let app: Awaited<ReturnType<typeof isolatedApp>> | undefined;
  try {
    app = await isolatedApp({ seeded: false, objectStoreEndpoint: `http://127.0.0.1:${address.port}` });
    expect((await fetch(app.origin + '/healthz')).status).toBe(200);
    const failed = await fetch(app.origin + '/ready');
    expect(failed.status).toBe(503);
    expect(await failed.json()).toMatchObject({ ok: false, redis: true, s3: false, storage: 'json' });

    available = true;
    const recovered = await fetch(app.origin + '/ready');
    expect(recovered.status).toBe(200);
    expect(await recovered.json()).toMatchObject({ ok: true, redis: true, s3: true, storage: 'json' });
  } finally {
    try { await app?.stop(); }
    finally { await new Promise<void>(resolve => storage.close(() => resolve())); }
  }
}, 30_000);
