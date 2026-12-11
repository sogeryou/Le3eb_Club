import express from 'express';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createSnapshotBackup } from '../../backend/storage/snapshotBackup.js';
import { registerWelcomeAuth } from '../../backend/routes/welcomeAuth.js';
import { hashEmailCode, localVerificationCodeStore } from '../../backend/auth/emailCode.js';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';
import { registerUploadRoutes, storeRegistrationAvatar } from '../../backend/routes/uploads.js';
import type { AppContext } from '../../backend/app/context.js';
const config = vi.hoisted(() => ({ NODE_ENV: 'production', STAGING_MODE: 'false', S3_BUCKET: 'fixture', S3_ACCESS_KEY_ID: 'mock',
  S3_SECRET_ACCESS_KEY: 'mock-secret', S3_FORCE_PATH_STYLE: true, S3_REGION: 'auto', S3_BUCKET_VISIBILITY: 'private',
  S3_ENDPOINT: '', S3_PUBLIC_BASE_URL: undefined as string | undefined }));
vi.mock('../../backend/config/env.js', () => ({ loadEnv: () => config }));
vi.mock('../../backend/cache/redis.js', () => {
  const data = new Map<string, string>();
  return { getCache: () => ({ get: async (key: string) => data.get(key) ?? null,
    setex: async (key: string, _ttl: number, value: string) => { data.set(key, value); },
    del: async (key: string) => Number(data.delete(key)) }) };
});
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=', 'base64');
const objects = new Map<string, { bytes: Buffer; mime: string }>();
let endpoint: ReturnType<typeof createServer>;
let app: express.Express;
const users = [{ id: 'fixture-user', email: 'fixture@example.invalid', avatarUrl: '' }];
beforeAll(async () => {
  endpoint = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    // A private bucket mock: authenticated SDK and presigned PUT only, no anonymous GET.
    const authorized = req.headers.authorization?.startsWith('AWS4-HMAC-SHA256 ') || (req.method === 'PUT' && url.searchParams.has('X-Amz-Signature'));
    if (!authorized) { res.writeHead(403); res.end(); return; }
    const key = decodeURIComponent(url.pathname.replace('/fixture/', ''));
    if (req.method === 'PUT') {
      if (objects.has(key) && req.headers['if-none-match'] === '*') { res.writeHead(412); res.end(); return; }
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      objects.set(key, { bytes: Buffer.concat(chunks), mime: req.headers['content-type']! });
      res.writeHead(200, { ETag: '"fixture-etag"' }); res.end(); return;
    }
    const object = objects.get(key);
    if (!object) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', object.mime); res.setHeader('ETag', '"fixture-etag"');
    const bytes = req.headers.range ? object.bytes.subarray(0, 12) : object.bytes;
    res.setHeader('Content-Length', bytes.length); res.end(req.method === 'HEAD' ? undefined : bytes);
  });
  await new Promise<void>(resolve => endpoint.listen(0, '127.0.0.1', resolve));
  const address = endpoint.address() as { port: number }; config.S3_ENDPOINT = `http://127.0.0.1:${address.port}`;
  app = express(); app.use(express.json());
  const context = { users, wallets: {}, deviceBans: [], authMiddleware: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.get('Authorization') !== 'Bearer fixture') return res.sendStatus(401); (req as express.Request & { authUserId: string }).authUserId = users[0].id; next();
  }, getUserById: (id: string) => users.find(user => user.id === id), persistState: vi.fn(),
    sendError: (res: express.Response, status: number, code: string) => res.status(status).json({ code }),
  } as unknown as AppContext;
  registerUploadRoutes(app, context);
  registerWelcomeAuth(app, context, async user => ({ user }));
});
afterAll(async () => { await new Promise<void>(resolve => endpoint.close(() => resolve())); });
it('stores registration avatars and serves only the published profile avatar from a private S3 bucket', async () => {
  const url = await storeRegistrationAvatar(users[0].id, image);
  expect(url).toMatch(/^\/api\/uploads\/avatar\/uploads\/fixture-user\/avatars\/[a-f0-9]{32}\.png$/);
  expect((await request(app).get(url)).status).toBe(404); // pending registration cannot publish an arbitrary object
  users[0].avatarUrl = url;
  const read = await request(app).get(url); expect(read.status).toBe(200); expect(read.body).toEqual(image);
  const key = url.replace('/api/uploads/avatar/', '');
  expect((await fetch(config.S3_ENDPOINT + '/fixture/' + key)).status).toBe(403);
});
it('uses existing settings presign/commit APIs, rejects foreign keys and never exposes backup objects', async () => {
  expect((await request(app).post('/api/uploads/signed').send({ purpose: 'avatar', mime: 'image/png' })).status).toBe(401);
  const signed = await request(app).post('/api/uploads/signed').set('Authorization', 'Bearer fixture').send({ purpose: 'avatar', mime: 'image/png' });
  expect(signed.status).toBe(200); expect(signed.body.url).toContain('/fixture/uploads/fixture-user/avatars/');
  const put = await fetch(signed.body.url, { method: 'PUT', headers: { 'Content-Type': 'image/png', ...signed.body.headers }, body: image });
  expect(put.status).toBe(200);
  const commit = (key: string) => request(app).post('/api/uploads/commit').set('Authorization', 'Bearer fixture').send({ purpose: 'avatar', key });
  expect((await commit(signed.body.key.replace('fixture-user', 'another-user'))).status).toBe(403);
  expect((await commit('backups/storage/storage-2026-12-11.json')).status).toBe(403);
  const saved = await commit(signed.body.key); expect(saved.status).toBe(201);
  expect(saved.body.avatarUrl).toBe('/api/uploads/avatar/' + signed.body.key);
  expect((await request(app).get(saved.body.avatarUrl)).body).toEqual(image);
  objects.set('backups/storage/storage-2026-12-11.json', { bytes: Buffer.from('{"secret":"fixture"}'), mime: 'application/json' });
  for (const url of ['/api/uploads/avatar/backups/storage/storage-2026-12-11.json', '/api/uploads/avatar/uploads/fixture-user/avatars/storage-2026-12-11.json']) {
    expect((await request(app).get(url)).status).toBe(404);
  }
  expect((await fetch(config.S3_ENDPOINT + '/fixture/backups/storage/storage-2026-12-11.json')).status).toBe(403);
});
it('preserves public-base response URLs for avatar-only buckets and fails closed without either safe mode', async () => {
  config.S3_PUBLIC_BASE_URL = 'https://images.example.invalid/'; config.S3_BUCKET_VISIBILITY = 'public';
  expect(await storeRegistrationAvatar('fixture-user', image)).toMatch(/^https:\/\/images\.example\.invalid\/uploads\//);
  config.S3_PUBLIC_BASE_URL = undefined; config.S3_BUCKET_VISIBILITY = 'unknown';
  await expect(storeRegistrationAvatar('fixture-user', image)).rejects.toThrow('not configured');
  expect((await request(app).post('/api/uploads/signed').set('Authorization', 'Bearer fixture').send({ purpose: 'avatar', mime: 'image/png' })).status).toBe(503);
  config.S3_BUCKET_VISIBILITY = 'private';
});

it('uploads through the registration API using only a profile ticket and does not publish until completion', async () => {
  const email = 'registration@example.invalid';
  await localVerificationCodeStore.create({ email, purpose: 'login', codeHash: hashEmailCode('123456'), ttlSec: 300 });
  const proof = await request(app).post('/api/auth/welcome/email').send({ email, code: '123456' });
  expect(proof.status).toBe(200); expect(proof.body.kind).toBe('profile');
  expect((await request(app).post('/api/auth/welcome/avatar').set('Content-Type', 'image/png').send(image)).status).toBe(401);
  const uploaded = await request(app).post('/api/auth/welcome/avatar').set('Authorization', 'Bearer ' + proof.body.ticket).set('Content-Type', 'image/png').send(image);
  expect(uploaded.status).toBe(204);
  const result = await request(app).post('/api/auth/welcome/complete').set('Authorization', 'Bearer ' + proof.body.ticket)
    .send({ username: 'Fixture Player', gender: 'M', genderConfirmed: true, country: 'SA', birthDate: '2000-01-01', useDefaultAvatar: false });
  expect(result.status).toBe(201);
  expect(result.body.user.avatarUrl).toMatch(/^\/api\/uploads\/avatar\/uploads\/user_/);
  expect((await request(app).get(result.body.user.avatarUrl)).body).toEqual(image);
});
it('delivers real SDK-signed backups into the same private mock bucket and permits authenticated restore only', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'private-backup-'));
  const client = new S3Client({ endpoint: config.S3_ENDPOINT, region: 'auto', forcePathStyle: true,
    credentials: { accessKeyId: 'mock', secretAccessKey: 'mock-secret' } });
  const bytes = '{"users":[],"version":1}';
  try {
    writeFileSync(path.join(root, 'storage-2026-12-11.json'), bytes);
    const backup = createSnapshotBackup({ enabled: true, bucketVisibility: 'private', prefix: 'backups/integration',
      bucket: 'fixture', accessKeyId: 'mock', secretAccessKey: 'mock-secret' }, client);
    expect(await backup.sync(root)).toEqual({ uploaded: 1, failed: 0 });
    expect(await backup.sync(root)).toEqual({ uploaded: 0, failed: 0 });
    const key = [...objects.keys()].find(key => key.startsWith('backups/integration/'))!;
    expect((await fetch(config.S3_ENDPOINT + '/fixture/' + key)).status).toBe(403);
    expect((await request(app).get('/api/uploads/avatar/' + key)).status).toBe(404);
    const restored = await client.send(new GetObjectCommand({ Bucket: 'fixture', Key: key }));
    expect(await restored.Body!.transformToString()).toBe(bytes);
  } finally { client.destroy(); rmSync(root, { recursive: true, force: true }); }
});
