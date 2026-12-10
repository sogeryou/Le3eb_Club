import express from 'express';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { getCache } from '../cache/redis.js';
import { verifyAppleIdentity } from '../auth/appleIdentity.js';
import { verifyGoogleIdentity } from '../auth/googleIdentity.js';
import type { AppContext } from '../app/context.js';

type Provider = 'google' | 'apple';
type Identity = { subject: string; email?: string; authoritativeEmail?: boolean };
type Flow = { provider: Provider; secretHash: string; nonce: string; verifier: string; identity?: Identity; failed?: boolean };
const random = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('base64url');
const stateSchema = z.string().regex(/^[\w-]{43}$/);
const key = (state: string) => 'welcome:browser:' + state;

/** System-browser flow for Android Apple and both Google platforms. No app tokens in redirect URLs. */
export function registerBrowserIdentity(app: express.Application, ctx: AppContext,
  finish: (res: express.Response, provider: Provider, identity: Identity, deviceId?: string) => Promise<unknown>) {
  const bad = (res: express.Response, status: number, code: string) => ctx.sendError(res, status, code, code);
  const route = (handler: (req: express.Request, res: express.Response) => Promise<unknown>): express.RequestHandler =>
    (req, res) => { void handler(req, res).catch(() => { if (!res.headersSent) bad(res, 503, 'AUTH_UNAVAILABLE'); }); };
  const config = (provider: Provider) => provider === 'apple'
    ? { clientId: process.env.APPLE_AUTH_SERVICE_ID, redirect: process.env.APPLE_AUTH_REDIRECT_URI }
    : { clientId: process.env.GOOGLE_AUTH_CLIENT_ID, redirect: process.env.GOOGLE_AUTH_REDIRECT_URI };
  app.post('/api/auth/welcome/browser/start', route(async (req, res) => {
    const parsed = z.object({ provider: z.enum(['google', 'apple']) }).safeParse(req.body);
    if (!parsed.success) return bad(res, 422, 'AUTH_FIELDS_INVALID');
    const { provider } = parsed.data;
    const { clientId, redirect } = config(provider);
    if (!clientId || !redirect?.startsWith('https://') || (provider === 'google' && !process.env.GOOGLE_AUTH_CLIENT_SECRET)) {
      return bad(res, 503, provider === 'apple' ? 'AUTH_APPLE_UNAVAILABLE' : 'AUTH_GOOGLE_UNAVAILABLE');
    }
    const state = random(), flowToken = random(), nonce = random(), verifier = random();
    await getCache().setex(key(state), 600, JSON.stringify({ provider, secretHash: digest(flowToken), nonce, verifier } satisfies Flow));
    const url = new URL(provider === 'apple' ? 'https://appleid.apple.com/auth/authorize' : 'https://accounts.google.com/o/oauth2/v2/auth');
    const params: Record<string, string> = { client_id: clientId, redirect_uri: redirect,
      response_type: provider === 'apple' ? 'code id_token' : 'code', scope: provider === 'apple' ? 'name email' : 'openid email profile', state, nonce };
    if (provider === 'apple') params.response_mode = 'form_post';
    else Object.assign(params, { code_challenge: digest(verifier), code_challenge_method: 'S256' });
    url.search = new URLSearchParams(params).toString();
    return res.json({ url: url.toString(), state, flowToken });
  }));
  const callback = route(async (req, res) => {
    const input = req.method === 'POST' ? req.body : req.query;
    const state = stateSchema.safeParse(input.state);
    if (!state.success) return bad(res, 400, 'AUTH_FIELDS_INVALID');
    const value = await getCache().get(key(state.data));
    if (!value) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    const flow = JSON.parse(value) as Flow;
    if (flow.identity || flow.failed || !(await getCache().setnx(key(state.data) + ':callback', 600, '1'))) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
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
    await getCache().setex(key(state.data), 120, JSON.stringify(flow));
    return res.redirect(303, 'club.le3eb.mobile://oauth?state=' + state.data);
  });
  app.get('/api/auth/welcome/browser/callback', callback);
  app.post('/api/auth/welcome/browser/callback', express.urlencoded({ extended: false, limit: '24kb' }), callback);
  app.post('/api/auth/welcome/browser/result', route(async (req, res) => {
    const parsed = z.object({ state: stateSchema, flowToken: stateSchema, deviceId: z.string().max(128).optional() }).safeParse(req.body);
    if (!parsed.success) return bad(res, 422, 'AUTH_FIELDS_INVALID');
    const value = await getCache().get(key(parsed.data.state));
    if (!value) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    const flow = JSON.parse(value) as Flow;
    if (!timingSafeEqual(Buffer.from(flow.secretHash), Buffer.from(digest(parsed.data.flowToken)))) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    if (!flow.identity && !flow.failed) return bad(res, 409, 'AUTH_PENDING');
    if (!(await getCache().del(key(parsed.data.state)))) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    if (flow.failed || !flow.identity) return bad(res, 401, 'AUTH_PROVIDER_FAILED');
    return finish(res, flow.provider, flow.identity, parsed.data.deviceId);
  }));
}
