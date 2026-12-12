/** Exact allowlisted app destination; provider HTTPS callbacks are configured separately. */
export const MOBILE_AUTH_REDIRECT = 'club.le3eb.mobile://oauth';
export interface BrowserAuthStart { url: string; state: string }
export interface BrowserAuthExchange { state: string; code: string; verifier: string; redirectUri: string }

/** Only a bound callback may be exchanged; reject ambiguous or extra URL credentials. */
export function browserAuthExchange(url: string, state: string, verifier: string): BrowserAuthExchange {
  const parsed = new URL(url);
  const keys = [...parsed.searchParams.keys()];
  if (parsed.protocol + '//' + parsed.host + parsed.pathname !== MOBILE_AUTH_REDIRECT ||
      parsed.username || parsed.password || parsed.hash || keys.length !== 2 ||
      parsed.searchParams.getAll('state').length !== 1 || parsed.searchParams.getAll('code').length !== 1 ||
      parsed.searchParams.get('state') !== state || !/^[\w-]{43}$/.test(state) ||
      !/^[\w-]{43}$/.test(parsed.searchParams.get('code') ?? '') || !/^[a-f0-9]{64}$/.test(verifier)) {
    throw new Error('AUTH_PROOF_EXPIRED');
  }
  return { state, code: parsed.searchParams.get('code')!, verifier, redirectUri: MOBILE_AUTH_REDIRECT };
}
