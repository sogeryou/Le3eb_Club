import express from 'express';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { getCache } from '../cache/redis.js';
import { verifyAppleIdentity } from '../auth/appleIdentity.js';
import { verifyGoogleIdentity } from '../auth/googleIdentity.js';
import type { AppContext } from '../app/context.js';
import { MOBILE_AUTH_REDIRECT } from '../../shared/browserAuth.js';
import { RegionSignalsSchema } from '../../shared/regions.js';

type Provider = 'google' | 'apple';
type Identity = { subject: string; email?: string; authoritativeEmail?: boolean };
type Flow = { provider: Provider; challenge: string; redirectUri: string; expiresAt: number; nonce: string; verifier: string; codeHash?: string; identity?: Identity; failed?: boolean };
const random = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('base64url');
const stateSchema = z.string().regex(/^[\w-]{43}$/);
const key = (state: string) => 'welcome:browser:' + state;
const appDigest = (value: string) => createHash('sha256').update(value).digest('hex');
const same = (left: string, right: string) => left.length === right.length && timingSafeEqual(Buffer.from(left), Buffer.from(right));

/** System-browser flow for Android Apple and both Google platforms. No app tokens in redirect URLs. */
export function registerBrowserIdentity(app: express.Application, ctx: AppContext,
  finish: (res: express.Response, provider: Provider, identity: Identity, deviceId?: string, req?: express.Request) => Promise<unknown>) {
  const bad = (res: express.Response, status: number, code: string) => ctx.sendError(res, status, code, code);
  const route = (handler: (req: express.Request, res: express.Response) => Promise<unknown>): express.RequestHandler =>
    (req, res) => { void handler(req, res).catch(() => { if (!res.headersSent) bad(res, 503, 'AUTH_UNAVAILABLE'); }); };
  const config = (provider: Provider) => provider === 'apple'
    ? { clientId: process.env.APPLE_AUTH_SERVICE_ID, redirect: process.env.APPLE_AUTH_REDIRECT_URI }
    : { clientId: process.env.GOOGLE_AUTH_CLIENT_ID, redirect: process.env.GOOGLE_AUTH_REDIRECT_URI };
  app.use('/api/auth/welcome/browser', (_req, res, next) => { res.set('Cache-Control', 'no-store'); res.set('Referrer-Policy', 'no-referrer'); next(); });
  app.post('/api/auth/welcome/browser/start', route(async (req, res) => {
    const parsed = z.object({ provider: z.enum(['google', 'apple']), challenge: z.string().regex(/^[a-f0-9]{64}$/),
      redirectUri: z.literal(MOBILE_AUTH_REDIRECT) }).strict().safeParse(req.body);
    if (!parsed.success) return bad(res, 422, 'AUTH_FIELDS_INVALID');
    const { provider } = parsed.data;
    const { clientId, redirect } = config(provider);
    if (!clientId || !redirect?.startsWith('https://') || (provider === 'google' && !process.env.GOOGLE_AUTH_CLIENT_SECRET)) {
      return bad(res, 503, provider === 'apple' ? 'AUTH_APPLE_UNAVAILABLE' : 'AUTH_GOOGLE_UNAVAILABLE');
    }
    const state = random(), nonce = random(), verifier = random();
    await getCache().setex(key(state), 600, JSON.stringify({ provider, challenge: parsed.data.challenge,
      redirectUri: parsed.data.redirectUri, expiresAt: Date.now() + 600_000, nonce, verifier } satisfies Flow));
    const url = new URL(provider === 'apple' ? 'https://appleid.apple.com/auth/authorize' : 'https://accounts.google.com/o/oauth2/v2/auth');
    const params: Record<string, string> = { client_id: clientId, redirect_uri: redirect,
      response_type: provider === 'apple' ? 'code id_token' : 'code', scope: provider === 'apple' ? 'name email' : 'openid email profile', state, nonce };
    if (provider === 'apple') params.response_mode = 'form_post';
    else Object.assign(params, { code_challenge: digest(verifier), code_challenge_method: 'S256' });
    url.search = new URLSearchParams(params).toString();
    return res.json({ url: url.toString(), state });
  }));
  const callback = route(async (req, res) => {
    const input = req.method === 'POST' ? req.body : req.query;
    const state = stateSchema.safeParse(input.state);
    if (!state.success) return bad(res, 400, 'AUTH_FIELDS_INVALID');
    const value = await getCache().get(key(state.data));
    if (!value) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    const flow = JSON.parse(value) as Flow;
    if (flow.redirectUri !== MOBILE_AUTH_REDIRECT || !Number.isFinite(flow.expiresAt) || flow.expiresAt <= Date.now() || flow.codeHash || flow.identity || flow.failed || !(await getCache().setnx(key(state.data) + ':callback', 600, '1'))) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    const { clientId, redirect } = config(flow.provider);
    try {
      if (!clientId || !redirect || input.error) throw new Error('Provider cancelled');
      if (flow.provider === 'apple') {
        if (typeof input.id_token !== 'string' || input.id_token.length > 16000) throw new Error('Missing token');
        flow.identity = await verifyAppleIdentity(input.id_token, clientId, flow.nonce);
      } else {
        if (typeof input.code !== 'string' || input.code.length > 4000) throw new Error('Missing code');
        const result = await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code: input.code, client_id: clientId, client_secret: process.env.GOOGLE_AUTH_CLIENT_SECRET!,
            redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: flow.verifier }), signal: AbortSignal.timeout(8000) });
        if (!result.ok) throw new Error('Exchange failed');
        const tokens = await result.json() as { id_token: string };
        flow.identity = await verifyGoogleIdentity(tokens.id_token, clientId, flow.nonce);
      }
    } catch { flow.failed = true; }
    if (flow.expiresAt <= Date.now()) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    const code = random();
    flow.codeHash = digest(code);
    flow.expiresAt = Math.min(flow.expiresAt, Date.now() + 60_000);
    await getCache().setex(key(state.data), 60, JSON.stringify(flow));
    res.set('Referrer-Policy', 'no-referrer');
    return res.redirect(303, flow.redirectUri + '?' + new URLSearchParams({ state: state.data, code }));
  });
  app.get('/api/auth/welcome/browser/callback', callback);
  app.post('/api/auth/welcome/browser/callback', express.urlencoded({ extended: false, limit: '24kb' }), callback);
  app.post('/api/auth/welcome/browser/result', route(async (req, res) => {
    const parsed = z.object({ state: stateSchema, code: stateSchema, verifier: z.string().regex(/^[a-f0-9]{64}$/),
      redirectUri: z.literal(MOBILE_AUTH_REDIRECT), deviceId: z.string().max(128).optional(), regionSignals: RegionSignalsSchema.optional() }).strict().safeParse(req.body);
    if (!parsed.success) return bad(res, 422, 'AUTH_FIELDS_INVALID');
    const value = await getCache().get(key(parsed.data.state));
    if (!value) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    const flow = JSON.parse(value) as Flow;
    if (!Number.isFinite(flow.expiresAt) || flow.expiresAt <= Date.now() || flow.redirectUri !== parsed.data.redirectUri || !flow.codeHash ||
      !same(flow.challenge, appDigest(parsed.data.verifier)) || !same(flow.codeHash, digest(parsed.data.code))) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    if (!(await getCache().del(key(parsed.data.state)))) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    if (flow.failed || !flow.identity) return bad(res, 401, 'AUTH_PROVIDER_FAILED');
    return finish(res, flow.provider, flow.identity, parsed.data.deviceId, req);
  }));
}
