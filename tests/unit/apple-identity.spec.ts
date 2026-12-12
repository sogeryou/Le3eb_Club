import { afterEach, expect, it, vi } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { verifyAppleIdentity } from '../../backend/auth/appleIdentity.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const keys = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'apple-test' }] };
const sign = (claims: Record<string, unknown> = {}, options: jwt.SignOptions = {}) => jwt.sign({
  sub: 'stable-apple-subject', email: 'hidden@privaterelay.appleid.com', email_verified: 'true', nonce: 'challenge',
  ...claims,
}, privateKey, { algorithm: 'RS256', keyid: 'apple-test', issuer: 'https://appleid.apple.com', audience: 'club.le3eb.mobile', expiresIn: 300, ...options });
afterEach(() => vi.unstubAllGlobals());
it('verifies Apple signature and nonce and accepts private relay addresses', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(keys)));
  expect(await verifyAppleIdentity(sign(), 'club.le3eb.mobile', 'challenge')).toMatchObject({ subject: 'stable-apple-subject', email: 'hidden@privaterelay.appleid.com' });
});
it.each([
  [{ nonce: 'wrong' }, {}], [{}, { audience: 'another-app' }], [{}, { issuer: 'https://attacker.invalid' }],
  [{}, { expiresIn: -10 }], [{ email_verified: false }, {}],
])('rejects invalid Apple claims %j', async (claims, options) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(keys)));
  await expect(verifyAppleIdentity(sign(claims, options), 'club.le3eb.mobile', 'challenge')).rejects.toThrow();
});
it('supports returning subjects whose email is no longer included', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(keys)));
  expect(await verifyAppleIdentity(sign({ email: undefined, email_verified: undefined }), 'club.le3eb.mobile', 'challenge')).toMatchObject({ subject: 'stable-apple-subject' });
});
it('rejects forged signatures', async () => {
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const forged = jwt.sign({ sub: 'stable', nonce: 'challenge' }, other.privateKey, { algorithm: 'RS256', keyid: 'apple-test', audience: 'club.le3eb.mobile', issuer: 'https://appleid.apple.com', expiresIn: 300 });
  await expect(verifyAppleIdentity(forged, 'club.le3eb.mobile', 'challenge')).rejects.toThrow();
});
it('rejects tokens without an expiry claim', async () => {
  const noExpiry = jwt.sign({ sub: 'stable', nonce: 'challenge' }, privateKey, { algorithm: 'RS256', keyid: 'apple-test', issuer: 'https://appleid.apple.com', audience: 'club.le3eb.mobile' });
  await expect(verifyAppleIdentity(noExpiry, 'club.le3eb.mobile', 'challenge')).rejects.toThrow();
});
