import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { catchAsyncErrors, jsonErrorHandler } from '../../backend/middleware/errors.js';

function appWith(register: (app: express.Express) => void) {
  const app = express();
  catchAsyncErrors(app);
  app.use(express.json());
  register(app);
  app.use(jsonErrorHandler);
  return app;
}

describe('HTTP error handling', () => {
  it('turns a rejected async handler into a JSON 500 instead of an unhandled rejection', async () => {
    const app = appWith(app => app.get('/boom', async () => { throw new Error('disk full'); }));
    const response = await request(app).get('/boom');
    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
      legacyError: 'Internal server error',
    });
    expect(JSON.stringify(response.body)).not.toContain('disk full');
  });

  it('catches rejections from async middleware too', async () => {
    const app = appWith(app => {
      app.use(async () => { throw new Error('token store down'); });
      app.get('/after', (_req, res) => { res.json({ ok: true }); });
    });
    expect((await request(app).get('/after')).status).toBe(500);
  });

  it('answers a thrown sync handler with the same JSON shape', async () => {
    const app = appWith(app => app.get('/sync', () => { throw new Error('bad state'); }));
    const response = await request(app).get('/sync');
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
  });

  it('reports malformed JSON bodies as a 400 client error', async () => {
    const app = appWith(app => app.post('/echo', (req, res) => { res.json(req.body); }));
    const response = await request(app).post('/echo').set('Content-Type', 'application/json').send('{"broken"');
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_JSON');
  });

  it('keeps handlers that resolve normally unchanged', async () => {
    const app = appWith(app => app.get('/ok', async (_req, res) => { res.json({ ok: true }); }));
    const response = await request(app).get('/ok');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true });
  });
});
