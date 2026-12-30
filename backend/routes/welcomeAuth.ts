import express from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getCache } from '../cache/redis.js';
import { localVerificationCodeStore, normalizeAuthEmail } from '../auth/emailCode.js';
import { verifyGoogleIdentity } from '../auth/googleIdentity.js';
import { verifyAppleIdentity } from '../auth/appleIdentity.js';
import { registerBrowserIdentity } from './browserIdentity.js';
import { imageMime } from '../storage/avatarUpload.js';
import { storeRegistrationAvatar } from './uploads.js';
import { isDeviceBanned } from './ops.js';
import { DEFAULT_REGISTRATION_AVATAR, REGISTRATION_AVATAR_LIMIT, isAdultBirthDate, isValidNickname, normalizeNickname } from '../../shared/registration.js';
import type { AppContext } from '../app/context.js';
import { CountrySchema, RegistrationCountrySchema, RegionSignalsSchema } from '../../shared/regions.js';
import { ipSignal, observeAtLogin, parseClientSignals, placeAtRegistration, placementSignals, registrationOriginCountry } from '../domain/regions.js';
import { rejectIfWordlistBlocked } from '../domain/contentWordlist.js';

type User = AppContext['users'][number];
export type Proof = { authVersion?: number; mailboxVerified?: boolean; id: string; email: string; subject?: string; appleSubject?: string; userId?: string; kind?: 'profile' | 'confirm-google' | 'confirm-apple' };
const TTL = 20 * 60;
const token = () => randomBytes(32).toString('base64url');
export const proofKey = (ticket: string) => 'welcome:proof:' + ticket;
const bodyEmail = z.string().trim().email().max(254);
const device = z.string().max(128).optional();
const profile = z.object({
  username: z.string().max(128).refine(isValidNickname).transform(normalizeNickname),
  gender: z.enum(['M', 'F']),
  genderConfirmed: z.literal(true),
  useDefaultAvatar: z.boolean(),
  /** Single registration country field (`ZZ` = unspecified); `nationality` also accepted as an explicit alias. */
  country: RegistrationCountrySchema.optional(),
  nationality: CountrySchema.optional(),
  regionSignals: RegionSignalsSchema.optional(),
  birthDate: z.string().refine(date => isAdultBirthDate(date)),
  deviceId: device,
}).refine(row => Boolean(row.country || row.nationality));

export function registerWelcomeAuth(app: express.Application, ctx: AppContext, issueSession: (user: User) => Promise<unknown>) {
  const findEmail = (email: string) => ctx.users.find(user => normalizeAuthEmail(user.email) === email);
  const findGoogle = (subject: string) => ctx.users.find(user => user.googleSubject === subject);
  const findApple = (subject: string) => ctx.users.find(user => user.appleSubject === subject);
  const cache = () => getCache();
  const bad = (res: express.Response, status: number, code: string) => ctx.sendError(res, status, code, code);
  const blocked = (user: User | undefined, deviceId?: string) =>
    isDeviceBanned(ctx.deviceBans, deviceId) || user?.role === 'ADMIN' || Boolean(user?.deletion?.anonymizedAt);
  const read = async (key: string): Promise<Proof | null> => {
    const value = await cache().get(key);
    return value ? JSON.parse(value) as Proof : null;
  };
  const ticketFor = (req: express.Request) => /^Bearer ([\w-]{43})$/.exec(req.get('Authorization') ?? '')?.[1] ?? '';
  const saveTicket = async (res: express.Response, proof: Proof, kind: 'profile' | 'confirm-google' | 'confirm-apple') => {
    const ticket = token();
    await cache().setex(proofKey(ticket), TTL, JSON.stringify({ ...proof, kind }));
    return res.json({ kind, ticket, email: proof.email });
  };
  const login = async (res: express.Response, user: User, deviceId?: string, req?: express.Request) => {
    if (blocked(user, deviceId)) return bad(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE');
    if (user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD') {
      return res.json(await issueSession(user));
    }
    user.lastLoginAt = Date.now();
    if (req) observeAtLogin(user, placementSignals({ client: parseClientSignals(req.body?.regionSignals), ip: ipSignal(h => req.get(h), req.socket.remoteAddress) }), user.lastLoginAt);
    if (deviceId) user.deviceId = deviceId;
    try { ctx.companionLevelService?.recordCompanionLoginDay(user.id, user.lastLoginAt); } catch { /* non-fatal */ }
    return res.json({ kind: 'session', session: await issueSession(user) });
  };
  const route = (handler: (req: express.Request, res: express.Response) => Promise<unknown>): express.RequestHandler =>
    (req, res) => { void handler(req, res).catch(() => {
      if (!res.headersSent) bad(res, 503, 'AUTH_UNAVAILABLE');
    }); };
  app.use('/api/auth/welcome', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.post('/api/auth/welcome/email', route(async (req, res) => {
    const parsed = z.object({ email: bodyEmail, code: z.string().regex(/^\d{6}$/), deviceId: device,
      googleTicket: z.string().regex(/^[\w-]{43}$/).optional(), appleTicket: z.string().regex(/^[\w-]{43}$/).optional() }).safeParse(req.body);
    if (!parsed.success) return bad(res, 422, 'AUTH_FIELDS_INVALID');
    const { code, deviceId, googleTicket, appleTicket } = parsed.data;
    if (googleTicket && appleTicket) return bad(res, 422, 'AUTH_FIELDS_INVALID');
    const email = normalizeAuthEmail(parsed.data.email);
    const google = googleTicket ? await read(proofKey(googleTicket)) : null;
    const apple = appleTicket ? await read(proofKey(appleTicket)) : null;
    if (appleTicket && (!apple?.appleSubject || apple.kind !== 'confirm-apple' || apple.email !== email)) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    if (googleTicket && (!google?.subject || google.kind !== 'confirm-google' || google.email !== email)) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    const user = findEmail(email);
    if (blocked(user, deviceId)) return bad(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE');
    if (!localVerificationCodeStore.redeem(email, 'login', code)) return bad(res, 401, 'AUTH_EMAIL_CODE_INVALID');
    if (user && (user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD')) {
      if (appleTicket) await cache().del(proofKey(appleTicket));
      if (googleTicket) await cache().del(proofKey(googleTicket));
      return login(res, user, deviceId, req);
    }
    if (appleTicket && apple) {
      if (apple.userId && user?.id !== apple.userId) return bad(res, 409, 'AUTH_ACCOUNT_CHANGED');
      if (!(await cache().del(proofKey(appleTicket)))) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
      if (user && apple.appleSubject) {
        const other = findApple(apple.appleSubject);
        if ((other && other.id !== user.id) || (user.appleSubject && user.appleSubject !== apple.appleSubject)) return bad(res, 409, 'AUTH_APPLE_ALREADY_LINKED');
        user.appleSubject = apple.appleSubject;
      }
    }
    if (googleTicket) {
      if (!google || (google.userId && user?.id !== google.userId)) return bad(res, 409, 'AUTH_ACCOUNT_CHANGED');
      if (!(await cache().del(proofKey(googleTicket)))) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
      if (findEmail(email) !== user || google.userId !== user?.id || (google.authVersion ?? 0) !== (user?.authVersion ?? 0)
        || user?.deletion || user?.accountStatus === 'FROZEN' || user?.accountStatus === 'RISK_HOLD' || blocked(user, deviceId)) {
        return bad(res, 409, 'AUTH_ACCOUNT_CHANGED');
      }
      if (user && google.subject) {
        const other = findGoogle(google.subject);
        if ((other && other.id !== user.id) || (user.googleSubject && user.googleSubject !== google.subject)) {
          return bad(res, 409, 'AUTH_GOOGLE_ALREADY_LINKED');
        }
        user.googleSubject = google.subject;
      }
    }
    if (user) {
      user.emailVerifiedAt ||= Date.now();
      if (user.googleSubject) user.emailLoginVerifiedAt = Date.now();
      return login(res, user, deviceId, req);
    }
    return saveTicket(res, { id: 'user_' + randomUUID(), email, mailboxVerified: true, subject: google?.subject, appleSubject: apple?.appleSubject }, 'profile');
  }));
  app.post('/api/auth/welcome/google/start', route(async (_req, res) => {
    const clientId = process.env.GOOGLE_AUTH_CLIENT_ID;
    if (!clientId) return bad(res, 503, 'AUTH_GOOGLE_UNAVAILABLE');
    const nonce = token();
    await cache().setex('welcome:google:' + nonce, 600, '1');
    return res.json({ clientId, nonce });
  }));
  app.post('/api/auth/welcome/google', route(async (req, res) => {
    const clientId = process.env.GOOGLE_AUTH_CLIENT_ID;
    if (!clientId) return bad(res, 503, 'AUTH_GOOGLE_UNAVAILABLE');
    const parsed = z.object({ credential: z.string().min(1).max(16000),
      nonce: z.string().regex(/^[\w-]{43}$/), deviceId: device }).safeParse(req.body);
    if (!parsed.success) return bad(res, 422, 'AUTH_FIELDS_INVALID');
    const { credential, nonce, deviceId } = parsed.data;
    if (!(await cache().get('welcome:google:' + nonce))) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    const identity = await verifyGoogleIdentity(credential, clientId, nonce).catch(() => null);
    if (!identity || !(await cache().del('welcome:google:' + nonce))) return bad(res, 401, 'AUTH_GOOGLE_INVALID');
    return identityResult(res, 'google', identity, deviceId, req);
  }));
  const identityResult = async (res: express.Response, provider: 'google' | 'apple', identity: { subject: string; email?: string; authoritativeEmail?: boolean }, deviceId?: string, req?: express.Request) => {
    const linked = provider === 'apple' ? findApple(identity.subject) : findGoogle(identity.subject);
    if (linked) {
      if (provider === 'google' && (!identity.email || normalizeAuthEmail(linked.email) !== normalizeAuthEmail(identity.email))) {
        return bad(res, 409, 'AUTH_GOOGLE_ALREADY_LINKED');
      }
      return login(res, linked, deviceId, req);
    }
    if (!identity.email) return bad(res, 422, 'AUTH_EMAIL_REQUIRED');
    const email = normalizeAuthEmail(identity.email);
    const match = findEmail(email);
    if (blocked(match, deviceId)) return bad(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE');
    return saveTicket(res, { id: 'user_' + randomUUID(), email,
      ...(provider === 'apple' ? { appleSubject: identity.subject } : { subject: identity.subject, authVersion: match?.authVersion }), userId: match?.id,
    }, match || (provider === 'google' && !identity.authoritativeEmail) ? `confirm-${provider}` : 'profile');
  };
  app.post('/api/auth/welcome/apple/start', route(async (_req, res) => {
    if (!process.env.APPLE_AUTH_CLIENT_ID) return bad(res, 503, 'AUTH_APPLE_UNAVAILABLE');
    const nonce = token();
    await cache().setex('welcome:apple:' + nonce, 600, '1');
    return res.json({ nonce });
  }));
  app.post('/api/auth/welcome/apple', route(async (req, res) => {
    const audience = process.env.APPLE_AUTH_CLIENT_ID;
    if (!audience) return bad(res, 503, 'AUTH_APPLE_UNAVAILABLE');
    const parsed = z.object({ credential: z.string().min(1).max(16000), nonce: z.string().regex(/^[\w-]{43}$/), deviceId: device }).safeParse(req.body);
    if (!parsed.success) return bad(res, 422, 'AUTH_FIELDS_INVALID');
    const { credential, nonce, deviceId } = parsed.data;
    if (!(await cache().get('welcome:apple:' + nonce))) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    const identity = await verifyAppleIdentity(credential, audience, nonce).catch(() => null);
    if (!identity || !(await cache().del('welcome:apple:' + nonce))) return bad(res, 401, 'AUTH_APPLE_INVALID');
    return identityResult(res, 'apple', identity, deviceId, req);
  }));
  registerBrowserIdentity(app, ctx, identityResult);
  app.post('/api/auth/welcome/avatar',
    express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: REGISTRATION_AVATAR_LIMIT }),
    route(async (req, res) => {
      const ticket = ticketFor(req);
      const proof = ticket && await read(proofKey(ticket));
      if (proof?.kind !== 'profile') return bad(res, 401, 'AUTH_PROOF_EXPIRED');
      if (!Buffer.isBuffer(req.body) || imageMime(req.body) !== req.get('Content-Type')) {
        return bad(res, 422, 'AUTH_AVATAR_INVALID');
      }
      const url = await storeRegistrationAvatar(proof.id, req.body);
      await cache().setex(proofKey(ticket) + ':avatar', TTL, url);
      return res.sendStatus(204);
    }),
  );
  app.post('/api/auth/welcome/complete', route(async (req, res) => {
    const ticket = ticketFor(req);
    const proof = ticket && await read(proofKey(ticket));
    if (!proof || proof.kind !== 'profile') return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    const parsed = profile.safeParse(req.body);
    if (!parsed.success) return bad(res, 422, 'AUTH_PROFILE_INVALID');
    if (blocked(undefined, parsed.data.deviceId)) return bad(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE');
    const avatarUrl = parsed.data.useDefaultAvatar ? DEFAULT_REGISTRATION_AVATAR
      : await cache().get(proofKey(ticket) + ':avatar');
    if (!avatarUrl) return bad(res, 422, 'AUTH_AVATAR_REQUIRED');
    const { username, birthDate, gender, deviceId } = parsed.data;
    if (!username) return bad(res, 422, 'AUTH_PROFILE_INVALID');
    if (rejectIfWordlistBlocked(ctx, res, 'username', username)) return;
    if (!(await cache().del(proofKey(ticket)))) return bad(res, 401, 'AUTH_PROOF_EXPIRED');
    if (findEmail(proof.email) || (proof.subject && findGoogle(proof.subject)) || (proof.appleSubject && findApple(proof.appleSubject))) return bad(res, 409, 'AUTH_ACCOUNT_CHANGED');
    const now = Date.now();
    const originCountry = registrationOriginCountry(parsed.data);
    const client = parseClientSignals(parsed.data.regionSignals);
    // Region is decided once via server-side multi-signal scoring (with default-region fallback + review queue).
    const user: User = placeAtRegistration({
      ...(parsed.data.nationality ? { nationality: parsed.data.nationality } : {}),
      country: parsed.data.country ?? parsed.data.nationality,
      birthDate, gender, deviceId, username, id: proof.id, email: proof.email, avatarUrl, role: 'USER', passwordHash: '', tokenEpoch: 0,
      ...(proof.subject && proof.mailboxVerified ? { emailLoginVerifiedAt: now } : {}),
      googleSubject: proof.subject, appleSubject: proof.appleSubject, createdAt: now, emailVerifiedAt: now, lastLoginAt: now,
      accountStatus: 'ACTIVE', followCount: 0,
    } as User, placementSignals({ nationality: originCountry, client, ip: ipSignal(h => req.get(h), req.socket.remoteAddress) }), client?.platform, now);
    ctx.users.push(user);
    ctx.wallets[user.id] = { userId: user.id, balance: 0, lastUpdated: now };
    try {
      ctx.persistState();
    } catch (error) {
      ctx.users.pop();
      delete ctx.wallets[user.id];
      await cache().setex(proofKey(ticket), TTL, JSON.stringify(proof));
      throw error;
    }
    return res.status(201).json(await issueSession(user));
  }));
}
