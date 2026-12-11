import { expect, it } from 'vitest';
import { signAccessToken, signCancellationToken, verifyAccessToken, verifyCancellationToken } from '../../backend/auth/tokens.js';

it('separates cancellation capability from normal and legacy-version business access', async () => {
  const proof = signCancellationToken('old-user', 'request-a');
  expect(verifyCancellationToken(proof)).toMatchObject({ sub: 'old-user', requestId: 'request-a' });
  expect(await verifyAccessToken(proof)).toBeNull();
  const access = signAccessToken('old-user', 'USER', 7);
  expect(await verifyAccessToken(access.token)).toMatchObject({ sub: 'old-user', authVersion: 7 });
  expect(verifyCancellationToken(access.token)).toBeNull();
  expect(verifyCancellationToken('invalid')).toBeNull();
});
