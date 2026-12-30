import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { metricsAccess } from '../../backend/observability/metricsAccess.js';

const TOKEN = 'metrics-token-for-tests-0123456789';
const ask = (options: Parameters<typeof metricsAccess>[0], authorization?: string) => {
  const next = vi.fn();
  const res = { statusCode: 200, headers: {} as Record<string, string>, body: undefined as unknown,
    status(code: number) { this.statusCode = code; return this; },
    setHeader(name: string, value: string) { this.headers[name] = value; },
    json(body: unknown) { this.body = body; return this; } };
  metricsAccess(options)({ headers: authorization === undefined ? {} : { authorization } } as Request, res as unknown as Response, next);
  return { allowed: next.mock.calls.length === 1, status: res.statusCode, body: res.body, headers: res.headers };
};

describe('metrics access', () => {
  it('lets only the configured token through, in production and elsewhere', () => {
    for (const production of [true, false]) {
      expect(ask({ token: TOKEN, production }, 'Bearer ' + TOKEN).allowed).toBe(true);
      for (const wrong of [undefined, '', 'Bearer ', 'Bearer wrong', 'Bearer ' + TOKEN + 'x', 'Bearer ' + TOKEN.slice(0, -1), TOKEN, 'Basic ' + TOKEN, 'bearer ' + TOKEN]) {
        const refused = ask({ token: TOKEN, production }, wrong);
        expect(refused.allowed, String(wrong)).toBe(false);
        expect(refused.status).toBe(401);
        expect(refused.headers['WWW-Authenticate']).toBe('Bearer');
        expect(JSON.stringify(refused.body)).not.toContain(TOKEN);
      }
    }
  });

  it('refuses everyone in production when no token is configured', () => {
    for (const authorization of [undefined, 'Bearer ', 'Bearer anything', 'Bearer undefined']) {
      const refused = ask({ production: true }, authorization);
      expect(refused.allowed).toBe(false);
      expect(refused.status).toBe(401);
    }
    expect(ask({ token: '', production: true }, 'Bearer ').allowed).toBe(false);
  });

  it('stays open outside production when no token is configured', () => {
    expect(ask({ production: false }).allowed).toBe(true);
    expect(ask({ token: undefined, production: false }, 'Bearer anything').allowed).toBe(true);
  });
});
