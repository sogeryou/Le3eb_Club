import { afterEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
const f = vi.hoisted(() => ({ request: vi.fn(), open: vi.fn() }));
vi.mock('../../mobile/node_modules/react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('../../mobile/node_modules/expo-apple-authentication', () => ({}));
vi.mock('../../mobile/node_modules/expo-web-browser', () => ({ maybeCompleteAuthSession: vi.fn(), openAuthSessionAsync: f.open }));
vi.mock('../../mobile/node_modules/expo-crypto', () => ({ getRandomBytesAsync: async () => new Uint8Array(32).fill(19),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, digestStringAsync: async (_algorithm: string, value: string) => createHash('sha256').update(value).digest('hex') }));
vi.mock('../../mobile/src/lib/runtime', () => ({ api: { request: f.request } }));
import { providerLogin } from '../../mobile/src/lib/auth';
import { MOBILE_AUTH_REDIRECT } from '../../shared/browserAuth';
afterEach(() => vi.clearAllMocks());
const state = 'a'.repeat(43), code = 'b'.repeat(43);
it('retains its own verifier and sends the callback code only in the bound POST exchange', async () => {
  f.request.mockResolvedValueOnce({ state, url: 'https://provider.fixture.invalid' }).mockResolvedValueOnce({ kind: 'deletion' });
  f.open.mockResolvedValue({ type: 'success', url: MOBILE_AUTH_REDIRECT + '?' + new URLSearchParams({ state, code }) });
  expect(await providerLogin('google')).toEqual({ kind: 'deletion' });
  const start = f.request.mock.calls[0][1].body;
  const result = f.request.mock.calls[1][1].body;
  expect(start).toEqual({ provider: 'google', redirectUri: MOBILE_AUTH_REDIRECT,
    challenge: createHash('sha256').update('13'.repeat(32)).digest('hex') });
  expect(result).toEqual({ state, code, verifier: '13'.repeat(32), redirectUri: MOBILE_AUTH_REDIRECT });
  expect(f.open).toHaveBeenCalledWith('https://provider.fixture.invalid', MOBILE_AUTH_REDIRECT);
});
it.each(['cancel', 'mismatch', 'missing-code'])('does not exchange a %s browser response', async response => {
  f.request.mockResolvedValueOnce({ state, url: 'https://provider.fixture.invalid' });
  f.open.mockResolvedValue(response === 'cancel' ? { type: 'cancel' } : { type: 'success', url: MOBILE_AUTH_REDIRECT +
    '?' + new URLSearchParams(response === 'mismatch' ? { state: 'c'.repeat(43), code } : { state }) });
  if (response === 'cancel') expect(await providerLogin('google')).toBeUndefined();
  else await expect(providerLogin('google')).rejects.toThrow('AUTH_PROOF_EXPIRED');
  expect(f.request).toHaveBeenCalledTimes(1);
});
