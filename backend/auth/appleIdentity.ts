import { createPublicKey, type JsonWebKey } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';

const claims = z.object({
  sub: z.string().min(1).max(255), exp: z.number(), nonce: z.string(),
  email: z.string().email().max(254).optional(),
  email_verified: z.union([z.literal(true), z.literal('true')]).optional(),
});
let cached: { keys: Array<JsonWebKey & { kid: string }>; expires: number } | undefined;

/** Only Apple's signed claims identify the user. Client-supplied names/emails are never identity proof. */
export async function verifyAppleIdentity(credential: string, audience: string, nonce: string) {
  const header = jwt.decode(credential, { complete: true })?.header;
  if (header?.alg !== 'RS256' || !header.kid) throw new Error('Invalid Apple credential');
  if (!cached || cached.expires <= Date.now() || !cached.keys.some(key => key.kid === header.kid)) {
    const response = await fetch('https://appleid.apple.com/auth/keys', { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Apple keys unavailable');
    const body = await response.json() as { keys: Array<JsonWebKey & { kid: string }> };
    cached = { keys: body.keys, expires: Date.now() + 3600_000 };
  }
  const key = cached.keys.find(key => key.kid === header.kid && key.kty === 'RSA');
  if (!key) throw new Error('Unknown Apple signing key');
  const payload = claims.parse(jwt.verify(credential, createPublicKey({ key, format: 'jwk' }), {
    algorithms: ['RS256'], audience, issuer: 'https://appleid.apple.com',
  }));
  if (payload.nonce !== nonce || (payload.email && !payload.email_verified)) throw new Error('Invalid Apple proof');
  return { subject: payload.sub, email: payload.email?.toLowerCase() };
}
