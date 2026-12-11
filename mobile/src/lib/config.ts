export function resolveApiOrigin(raw: string | undefined, development: boolean, platform: string) {
  const value = raw?.trim() || (development ? platform === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000' : '');
  if (!value) throw new Error('EXPO_PUBLIC_API_URL_REQUIRED');
  const url = new URL(value);
  const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(url.hostname);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
    (!development && (url.protocol !== 'https:' || local))) throw new Error('EXPO_PUBLIC_API_URL_INVALID');
  return url.origin;
}

export function webDestination(raw: string | undefined, development: boolean, apiOrigin: string, path: '/' | '/privacy' | '/terms') {
  // No guessed public website or development fallback in a release build.
  if (!raw?.trim() && !development) throw new Error('MOBILE_WEB_UNAVAILABLE');
  return resolveApiOrigin(raw?.trim() || apiOrigin, development, 'ios') + path;
}
