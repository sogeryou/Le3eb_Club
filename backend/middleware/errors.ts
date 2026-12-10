import type express from 'express';
import { logger } from '../logging/logger.js';

type Handler = (...args: unknown[]) => unknown;

/**
 * Express 4 does not pass rejected promises from async handlers to the error
 * middleware: they become unhandled rejections, which crash Node 22. This
 * wraps every handler registered on `app` afterwards so a rejection reaches
 * `next(err)`. Error handlers (four parameters) and non-function arguments,
 * such as paths or `app.get('setting')`, pass through untouched.
 */
export function catchAsyncErrors(app: express.Express) {
  const wrap = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(wrap);
    if (typeof value !== 'function' || value.length >= 4) return value;
    const handler = value as Handler;
    return function asyncSafe(req: unknown, res: unknown, next: (err?: unknown) => void) {
      const result = handler(req, res, next);
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        (result as Promise<unknown>).catch(next);
      }
    };
  };
  const target = app as unknown as Record<string, Handler>;
  for (const method of ['use', 'all', 'get', 'post', 'put', 'patch', 'delete']) {
    const original = target[method].bind(app);
    target[method] = (...args: unknown[]) => original(...args.map(wrap));
  }
}

const body = (code: string, message: string) => ({ error: { code, message }, legacyError: message });

/** Last middleware: every error leaves as the `{ error: { code, message } }` shape, never as HTML. */
export const jsonErrorHandler: express.ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json(body('INVALID_JSON', 'Request body is not valid JSON'));
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json(body('PAYLOAD_TOO_LARGE', 'Request body is too large'));
  }
  const status = Number(err?.status ?? err?.statusCode);
  if (status >= 400 && status < 500 && err?.expose) {
    return res.status(status).json(body('BAD_REQUEST', String(err.message)));
  }
  logger.error({ err, method: req.method, path: req.path }, 'request_failed');
  return res.status(500).json(body('INTERNAL_ERROR', 'Internal server error'));
};
