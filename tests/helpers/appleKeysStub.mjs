// Test-only preload for disposable servers: answers Apple's public-key endpoint with
// the key in APPLE_TEST_JWKS so integration tests can sign identity tokens locally.
// Loaded through NODE_OPTIONS by the spec; never imported by application code.
const keys = process.env.APPLE_TEST_JWKS;
if (keys) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === 'https://appleid.apple.com/auth/keys') return new Response(keys, { headers: { 'Content-Type': 'application/json' } });
    return realFetch(input, init);
  };
}
