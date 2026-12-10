import { Platform } from 'react-native';
import * as Apple from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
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
  const flow = await api.request<{ url: string; state: string; flowToken: string }>('/api/auth/welcome/browser/start', { method: 'POST', public: true, body: { provider } });
  const response = await WebBrowser.openAuthSessionAsync(flow.url, 'club.le3eb.mobile://oauth');
  if (response.type !== 'success') return;
  const resultUrl = new URL(response.url);
  if (resultUrl.protocol !== 'club.le3eb.mobile:' || resultUrl.hostname !== 'oauth' || resultUrl.searchParams.get('state') !== flow.state) throw new MobileApiError('AUTH_PROOF_EXPIRED');
  return api.request('/api/auth/welcome/browser/result', { method: 'POST', public: true, body: { state: flow.state, flowToken: flow.flowToken } });
}
