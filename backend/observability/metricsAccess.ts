import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

type MetricsAccessOptions = { token?: string; production: boolean };

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Who may read `/metrics`. With `METRICS_TOKEN` set, only requests that present it as a bearer
 * token. Without it, nobody in production; in development and tests the endpoint stays open so a
 * local Prometheus or a quick look needs no setup.
 */
export function metricsAccess({ token, production }: MetricsAccessOptions) {
  const expected = token ? digest(token) : null;
  return (req: Request, res: Response, next: NextFunction) => {
    if (!expected) {
      if (!production) return next();
      return void res.status(401).json({ error: { code: 'METRICS_UNAUTHORIZED', message: 'Unauthorized' } });
    }
    const header = req.headers.authorization ?? '';
    const presented = header.startsWith('Bearer ') ? header.slice(7) : '';
    // Compared as digests: equal length whatever was sent, and in constant time.
    if (presented && timingSafeEqual(digest(presented), expected)) return next();
    res.setHeader('WWW-Authenticate', 'Bearer');
    res.status(401).json({ error: { code: 'METRICS_UNAUTHORIZED', message: 'Unauthorized' } });
  };
}
