// Test-only preload for disposable servers: routes Google's JWKS and token-exchange
// endpoints to a local test HTTP stub so integration tests can sign RS256 ID tokens locally.
// Loaded through NODE_OPTIONS by the spec; never imported by application code.
const origin = process.env.GOOGLE_TEST_STUB_ORIGIN;
if (origin) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') return realFetch(origin + '/certs', init);
    if (url === 'https://oauth2.googleapis.com/token') return realFetch(origin + '/token', init);
    return realFetch(input, init);
  };
}
