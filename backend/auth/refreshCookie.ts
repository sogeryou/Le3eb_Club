import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { loadEnv } from '../config/env.js';

/**
 * Web sessions keep the refresh token in an httpOnly cookie instead of handing it to page scripts.
 *
 * A request counts as coming from a browser when it carries `Origin` or `Sec-Fetch-Site`. Browsers
 * set those themselves (every session-issuing route is a POST, and browsers send `Origin` on every
 * POST) and page scripts cannot add, change or remove them, so a web page cannot ask for the body
 * form by changing a parameter. The native app sends neither and keeps receiving the refresh token
 * in the response body. `Sec-Fetch-Mode` is not used: Node's fetch sends it too.
 */
export const REFRESH_COOKIE = 'le3eb_rt';
const COOKIE_PATH = '/api/auth';

const cookieOptions = (): CookieOptions => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: loadEnv().NODE_ENV === 'production',
  path: COOKIE_PATH,
});

export const isBrowserRequest = (req: Request) =>
  Boolean(req.headers.origin || req.headers['sec-fetch-site']);

/** The origins the API already serves: the page's own origin and the CORS allowlist. */
export function originAllowed(req: Request, allowlist: readonly string[]) {
  const origin = req.headers.origin;
  if (typeof origin !== 'string' || !origin || origin === 'null') return false;
  const host = req.get('host');
  return allowlist.includes(origin) || (Boolean(host) && origin === `${req.protocol}://${host}`);
}

export function readRefreshCookie(req: Request) {
  const prefix = REFRESH_COOKIE + '=';
  const value = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length);
  return value && /^[A-Za-z0-9_-]{20,200}$/.test(value) ? value : '';
}

export function setRefreshCookie(res: Response, refreshToken: string) {
  res.cookie(REFRESH_COOKIE, refreshToken, { ...cookieOptions(), maxAge: loadEnv().JWT_REFRESH_TTL_SEC * 1000 });
}

type RevokeRefresh = (token: string) => Promise<unknown>;

/**
 * For browser requests under /api/auth: every response that carries a session (`refreshToken` at the
 * top level or inside `session`) moves it into the cookie and drops it from the JSON. Issuing a new
 * session also revokes the refresh token the browser held before, so signing in again or changing the
 * password never leaves the previous one usable.
 *
 * These are the only answers that write the cookie. Nothing ever clears it: an answer to a sign-out or
 * to a refused refresh can arrive after a later sign-in, and clearing would remove that one's cookie.
 * A cookie whose token was ended on the server stays behind, useless, until the next sign-in replaces it.
 */
export function webRefreshCookie(revoke: RevokeRefresh) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!isBrowserRequest(req)) return next();
    const json = res.json.bind(res);
    res.json = (body?: unknown) => {
      const holders = [body, (body as { session?: unknown } | null | undefined)?.session]
        .filter((value): value is { refreshToken: string } =>
          Boolean(value) && typeof value === 'object' && typeof (value as { refreshToken?: unknown }).refreshToken === 'string');
      if (!holders.length) return json(body);
      const issued = holders[0].refreshToken;
      const previous = readRefreshCookie(req);
      const copy = structuredClone(body) as Record<string, unknown>;
      delete copy.refreshToken;
      if (copy.session && typeof copy.session === 'object') delete (copy.session as Record<string, unknown>).refreshToken;
      setRefreshCookie(res, issued);
      if (previous && previous !== issued) void revoke(previous).catch(() => undefined);
      return json(copy);
    };
    next();
  };
}
