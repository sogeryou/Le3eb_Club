import express from 'express';
import request from 'supertest';
import { createServer } from 'node:http';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { registerUploadRoutes } from '../../backend/routes/uploads.js';
import { registerOpsRoutes, type StoredSystemNotification, type SupportTicket } from '../../backend/routes/ops.js';
import type { AppContext } from '../../backend/app/context.js';

const config = vi.hoisted(() => ({
  NODE_ENV: 'production',
  STAGING_MODE: 'false',
  S3_BUCKET: 'fixture-tickets',
  S3_ACCESS_KEY_ID: 'mock',
  S3_SECRET_ACCESS_KEY: 'mock-secret',
  S3_FORCE_PATH_STYLE: true,
  S3_REGION: 'auto',
  S3_BUCKET_VISIBILITY: 'private',
  S3_ENDPOINT: '',
  S3_PUBLIC_BASE_URL: undefined as string | undefined,
}));

vi.mock('../../backend/config/env.js', () => ({ loadEnv: () => config }));

const pngImage = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=',
  'base64',
);

const objects = new Map<string, { bytes: Buffer; mime: string }>();
let endpoint: ReturnType<typeof createServer>;
let app: express.Express;

const users = [
  { id: 'user_a', role: 'USER', email: 'a@example.invalid' },
  { id: 'user_b', role: 'USER', email: 'b@example.invalid' },
  { id: 'admin_1', role: 'ADMIN', email: 'admin@example.invalid' },
];
const tickets: SupportTicket[] = [];
const systemNotifications: StoredSystemNotification[] = [];

beforeAll(async () => {
  endpoint = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    const authorized = req.headers.authorization?.startsWith('AWS4-HMAC-SHA256 ') ||
      (req.method === 'PUT' && url.searchParams.has('X-Amz-Signature'));
    if (!authorized) {
      res.writeHead(403);
      res.end();
      return;
    }
    const key = decodeURIComponent(url.pathname.replace('/fixture-tickets/', ''));
    if (req.method === 'PUT') {
      if (objects.has(key) && req.headers['if-none-match'] === '*') {
        res.writeHead(412);
        res.end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      objects.set(key, { bytes: Buffer.concat(chunks), mime: req.headers['content-type']! });
      res.writeHead(200, { ETag: '"ticket-etag"' });
      res.end();
      return;
    }
    const object = objects.get(key);
    if (!object) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader('Content-Type', object.mime);
    res.setHeader('ETag', '"ticket-etag"');
    const bytes = req.headers.range ? object.bytes.subarray(0, 12) : object.bytes;
    res.setHeader('Content-Length', bytes.length);
    res.end(req.method === 'HEAD' ? undefined : bytes);
  });
  await new Promise<void>(resolve => endpoint.listen(0, '127.0.0.1', resolve));
  const address = endpoint.address() as { port: number };
  config.S3_ENDPOINT = `http://127.0.0.1:${address.port}`;

  app = express();
  app.use(express.json());
  const authMiddleware: express.RequestHandler = (req, res, next) => {
    const token = req.get('Authorization')?.replace(/^Bearer /, '');
    const user = users.find(u => u.id === token);
    if (!user) return res.sendStatus(401);
    (req as express.Request & { authUserId?: string; authUser?: typeof user }).authUserId = user.id;
    (req as express.Request & { authUser?: typeof user }).authUser = user;
    next();
  };
  const requireAdmin = (): express.RequestHandler => (req, res, next) => {
    const user = (req as express.Request & { authUser?: { role?: string } }).authUser;
    if (user?.role !== 'ADMIN') return res.status(403).json({ code: 'AUTH_ADMIN_ONLY' });
    next();
  };
  const sendError = (res: express.Response, status: number, code: string) => res.status(status).json({ code });
  const getUserById = (id: string) => users.find(u => u.id === id);

  registerUploadRoutes(app, {
    authMiddleware,
    getUserById,
    persistState: vi.fn(),
    sendError,
  } as unknown as AppContext);

  registerOpsRoutes(app, {
    sendError,
    authMiddleware,
    requireAdmin,
    getUserById,
    couponTemplates: [],
    couponGrants: [],
    deviceBans: [],
    exposureLogs: [],
    tickets,
    systemNotifications,
    communityPosts: [],
    walletTransactions: [],
    persistState: vi.fn(),
    appendAuditLog: vi.fn(),
  });
});

afterAll(async () => {
  await new Promise<void>(resolve => endpoint.close(() => resolve()));
});

it('stores ticket attachments in a private S3 bucket and authorizes reads per owner/admin only', async () => {
  const signed = await request(app)
    .post('/api/uploads/signed')
    .set('Authorization', 'Bearer user_a')
    .send({ purpose: 'ticket_attachment', mime: 'image/png' });
  expect(signed.status).toBe(200);
  expect(signed.body.url).toContain('/fixture-tickets/uploads/user_a/tickets/');

  const put = await fetch(signed.body.url, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png', ...signed.body.headers },
    body: pngImage,
  });
  expect(put.status).toBe(200);

  // Anonymous S3 read is forbidden
  expect((await fetch(`${config.S3_ENDPOINT}/fixture-tickets/${signed.body.key}`)).status).toBe(403);

  // User B cannot attach User A's object
  const foreignAttach = await request(app)
    .post('/api/tickets')
    .set('Authorization', 'Bearer user_b')
    .send({ subject: 'RECHARGE', body: 'Trying foreign key', attachments: [{ key: signed.body.key }] });
  expect(foreignAttach.status).toBe(403);

  // User A creates ticket with private S3 attachment
  const created = await request(app)
    .post('/api/tickets')
    .set('Authorization', 'Bearer user_a')
    .send({ subject: 'RECHARGE', body: 'Private S3 attachment test', attachments: [{ key: signed.body.key, name: 's3.png' }] });
  expect(created.status).toBe(201);
  const attUrl = created.body.attachments[0].url as string;

  // Owner and admin can read; anonymous and user_b cannot
  expect((await request(app).get(attUrl)).status).toBe(401);
  expect((await request(app).get(attUrl).set('Authorization', 'Bearer user_b')).status).toBe(403);
  const ownerRead = await request(app).get(attUrl).set('Authorization', 'Bearer user_a');
  expect(ownerRead.status).toBe(200);
  expect(ownerRead.body).toEqual(pngImage);
  const adminUrl = `/api/admin/tickets/${created.body.id}/attachments/${created.body.attachments[0].id}`;
  const adminRead = await request(app).get(adminUrl).set('Authorization', 'Bearer admin_1');
  expect(adminRead.status).toBe(200);
  expect(adminRead.body).toEqual(pngImage);
});

it('fails closed for ticket attachments when bucket is public or visibility is unknown', async () => {
  config.S3_PUBLIC_BASE_URL = 'https://cdn.example.invalid';
  config.S3_BUCKET_VISIBILITY = 'public';
  expect((await request(app)
    .post('/api/uploads/signed')
    .set('Authorization', 'Bearer user_a')
    .send({ purpose: 'ticket_attachment', mime: 'image/png' })).status).toBe(503);

  config.S3_PUBLIC_BASE_URL = undefined;
  config.S3_BUCKET_VISIBILITY = 'unknown';
  expect((await request(app)
    .post('/api/uploads/signed')
    .set('Authorization', 'Bearer user_a')
    .send({ purpose: 'ticket_attachment', mime: 'image/png' })).status).toBe(503);

  config.S3_BUCKET_VISIBILITY = 'private';
});
