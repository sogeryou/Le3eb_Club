import { expect, it } from 'vitest';
import {
  signAccessToken,
  signCancellationToken,
  signDeletionRequestToken,
  verifyAccessToken,
  verifyCancellationToken,
  verifyDeletionRequestToken,
} from '../../backend/auth/tokens.js';

it('separates cancellation and request-deletion capabilities from normal business access', async () => {
  const cancelProof = signCancellationToken('old-user', 'request-a');
  expect(verifyCancellationToken(cancelProof)).toMatchObject({ sub: 'old-user', requestId: 'request-a' });
  expect(await verifyAccessToken(cancelProof)).toBeNull();
  expect(verifyDeletionRequestToken(cancelProof)).toBeNull();

  const requestProof = signDeletionRequestToken('frozen-user', 3);
  expect(verifyDeletionRequestToken(requestProof)).toEqual({ sub: 'frozen-user', authVersion: 3 });
  expect(await verifyAccessToken(requestProof)).toBeNull();
  expect(verifyCancellationToken(requestProof)).toBeNull();

  const access = signAccessToken('old-user', 'USER', 7);
  expect(await verifyAccessToken(access.token)).toMatchObject({ sub: 'old-user', authVersion: 7 });
  expect(verifyCancellationToken(access.token)).toBeNull();
  expect(verifyDeletionRequestToken(access.token)).toBeNull();
  expect(verifyCancellationToken('invalid')).toBeNull();
  expect(verifyDeletionRequestToken('invalid')).toBeNull();
});
