import { Platform } from 'react-native';
import * as Apple from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import * as Crypto from 'expo-crypto';
import { MOBILE_AUTH_REDIRECT, browserAuthExchange, type BrowserAuthStart } from '../../../shared/browserAuth';
import { api } from './runtime';
import { MobileApiError } from './client';
import type { WelcomeResult } from '../../../shared/contracts';

WebBrowser.maybeCompleteAuthSession();
export async function providerLogin(provider: 'google' | 'apple'): Promise<WelcomeResult | undefined> {
  if (provider === 'apple' && Platform.OS === 'ios') {
    if (!(await Apple.isAvailableAsync())) throw new MobileApiError('AUTH_APPLE_UNAVAILABLE');
    const { nonce } = await api.request<{ nonce: string }>('/api/auth/welcome/apple/start', { method: 'POST', public: true });
    let result: Apple.AppleAuthenticationCredential;
    try { result = await Apple.signInAsync({ requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL], nonce }); }
    catch (error) { if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') return; throw error; }
    if (!result.identityToken) throw new MobileApiError('AUTH_APPLE_INVALID');
    // Apple fullName/email may only be returned once. Signed subject/email are authoritative;
    // the existing profile form collects a nickname without relying on those optional fields.
    return api.request('/api/auth/welcome/apple', { method: 'POST', public: true, body: { credential: result.identityToken, nonce } });
  }
  const verifier = Array.from(await Crypto.getRandomBytesAsync(32), byte => byte.toString(16).padStart(2, '0')).join('');
  const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier);
  const flow = await api.request<BrowserAuthStart>('/api/auth/welcome/browser/start', { method: 'POST', public: true,
    body: { provider, challenge, redirectUri: MOBILE_AUTH_REDIRECT } });
  const response = await WebBrowser.openAuthSessionAsync(flow.url, MOBILE_AUTH_REDIRECT);
  if (response.type !== 'success') return;
  return api.request('/api/auth/welcome/browser/result', { method: 'POST', public: true,
    body: browserAuthExchange(response.url, flow.state, verifier) });
}
