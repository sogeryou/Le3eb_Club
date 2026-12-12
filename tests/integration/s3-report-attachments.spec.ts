import express from 'express';
import { createServer } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { AppContext } from '../../backend/app/context.js';
import type { ModerationReport } from '../../backend/domain/types.js';
import { registerUploadRoutes } from '../../backend/routes/uploads.js';
import { verifyReportAttachmentInputs, serveReportAttachment } from '../../backend/domain/moderation.js';

const config = vi.hoisted(() => ({
  NODE_ENV: 'production',
  STAGING_MODE: 'false',
  S3_BUCKET: 'fixture-reports',
  S3_ACCESS_KEY_ID: 'mock',
  S3_SECRET_ACCESS_KEY: 'mock-secret',
  S3_FORCE_PATH_STYLE: true,
  S3_REGION: 'auto',
  S3_BUCKET_VISIBILITY: 'private',
  S3_ENDPOINT: '',
  S3_PUBLIC_BASE_URL: undefined as string | undefined,
}));

vi.mock('../../backend/config/env.js', () => ({ loadEnv: () => config }));

const pngBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=',
  'base64',
);
const objects = new Map<string, { bytes: Buffer; mime: string }>();
let endpoint: ReturnType<typeof createServer>;
let app: express.Express;
const reports: ModerationReport[] = [];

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
    const key = decodeURIComponent(url.pathname.replace('/fixture-reports/', ''));
    if (req.method === 'PUT') {
      if (objects.has(key) && req.headers['if-none-match'] === '*') {
        res.writeHead(412);
        res.end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      objects.set(key, { bytes: Buffer.concat(chunks), mime: req.headers['content-type']! });
      res.writeHead(200, { ETag: '"report-etag"' });
      res.end();
      return;
    }
    const obj = objects.get(key);
    if (!obj) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader('Content-Type', obj.mime);
    res.setHeader('ETag', '"report-etag"');
    const bytes = req.headers.range ? obj.bytes.subarray(0, 12) : obj.bytes;
    res.setHeader('Content-Length', bytes.length);
    res.end(req.method === 'HEAD' ? undefined : bytes);
  });
  await new Promise<void>(resolve => endpoint.listen(0, '127.0.0.1', resolve));
  const address = endpoint.address() as { port: number };
  config.S3_ENDPOINT = `http://127.0.0.1:${address.port}`;

  app = express();
  app.use(express.json());
  const sendError = (res: express.Response, status: number, code: string, message: string) =>
    res.status(status).json({ error: { code, message } });
  const authMiddleware: express.RequestHandler = (req, res, next) => {
    const auth = req.get('Authorization');
    if (auth === 'Bearer reporter') {
      (req as express.Request & { authUserId: string }).authUserId = 'reporter_1';
      return next();
    }
    if (auth === 'Bearer other') {
      (req as express.Request & { authUserId: string }).authUserId = 'other_1';
      return next();
    }
    return res.sendStatus(401);
  };
  const context = {
    authMiddleware,
    sendError,
    getUserById: () => undefined,
    persistState: vi.fn(),
  } as unknown as AppContext;
  registerUploadRoutes(app, context);

  app.post('/test/reports', authMiddleware, async (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const verified = await verifyReportAttachmentInputs(userId, req.body?.attachments, reports, sendError, res);
    if (!verified) return;
    const report: ModerationReport = {
      id: `rep_${reports.length + 1}`,
      reporterUserId: userId,
      targetType: 'COMMUNITY_POST',
      targetId: 'post_1',
      reason: 'SPAM',
      status: 'PENDING',
      createdAt: Date.now(),
      attachments: verified,
    };
    reports.push(report);
    res.status(201).json(report);
  });

  app.get('/test/reports/:id/attachments/:attId', authMiddleware, async (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const report = reports.find(r => r.id === req.params.id);
    if (!report) return sendError(res, 404, 'REPORT_NOT_FOUND', 'Not found');
    if (report.reporterUserId !== userId) return sendError(res, 403, 'REPORT_ATTACHMENT_FORBIDDEN', 'Forbidden');
    await serveReportAttachment(report, req.params.attId, sendError, res);
  });
});

afterAll(async () => {
  await new Promise<void>(resolve => endpoint.close(() => resolve()));
});

it('stores and serves report attachments via private S3 bucket and blocks direct public reads', async () => {
  const signed = await request(app)
    .post('/api/uploads/signed')
    .set('Authorization', 'Bearer reporter')
    .send({ purpose: 'report_attachment', mime: 'image/png' });
  expect(signed.status).toBe(200);
  expect(signed.body.key).toMatch(/^uploads\/reporter_1\/reports\/[a-f0-9]{32}\.png$/);
  expect(signed.body.headers).toEqual({ 'If-None-Match': '*' });

  const put = await fetch(signed.body.url, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png', ...signed.body.headers },
    body: pngBytes,
  });
  expect(put.status).toBe(200);

  // Anonymous S3 GET is rejected.
  expect((await fetch(`${config.S3_ENDPOINT}/fixture-reports/${signed.body.key}`)).status).toBe(403);

  // Another user cannot attach reporter's key.
  const stolen = await request(app)
    .post('/test/reports')
    .set('Authorization', 'Bearer other')
    .send({ attachments: [{ key: signed.body.key, name: 'proof.png' }] });
  expect(stolen.status).toBe(403);

  // Reporter attaches verified key and can read it back; other user is forbidden.
  const created = await request(app)
    .post('/test/reports')
    .set('Authorization', 'Bearer reporter')
    .send({ attachments: [{ key: signed.body.key, name: 'proof.png' }] });
  expect(created.status).toBe(201);
  const attId = created.body.attachments[0].id;

  const ownerRead = await request(app)
    .get(`/test/reports/${created.body.id}/attachments/${attId}`)
    .set('Authorization', 'Bearer reporter');
  expect(ownerRead.status).toBe(200);
  expect(ownerRead.headers['cache-control']).toBe('private, no-store');
  expect(ownerRead.headers['x-content-type-options']).toBe('nosniff');
  expect(ownerRead.headers['content-security-policy']).toBe("default-src 'none'");
  expect(ownerRead.body).toEqual(pngBytes);

  const otherRead = await request(app)
    .get(`/test/reports/${created.body.id}/attachments/${attId}`)
    .set('Authorization', 'Bearer other');
  expect(otherRead.status).toBe(403);
});

it('fails closed when S3 bucket is public or has a public base URL', async () => {
  config.S3_PUBLIC_BASE_URL = 'https://cdn.example.invalid';
  const withPublicBase = await request(app)
    .post('/api/uploads/signed')
    .set('Authorization', 'Bearer reporter')
    .send({ purpose: 'report_attachment', mime: 'image/png' });
  expect(withPublicBase.status).toBe(503);
  expect(withPublicBase.body.error.code).toBe('REPORT_STORAGE_UNAVAILABLE');

  config.S3_PUBLIC_BASE_URL = undefined;
  config.S3_BUCKET_VISIBILITY = 'public';
  const publicBucket = await request(app)
    .post('/api/uploads/signed')
    .set('Authorization', 'Bearer reporter')
    .send({ purpose: 'report_attachment', mime: 'image/png' });
  expect(publicBucket.status).toBe(503);
  expect(publicBucket.body.error.code).toBe('REPORT_STORAGE_UNAVAILABLE');

  config.S3_BUCKET_VISIBILITY = 'private';
});
