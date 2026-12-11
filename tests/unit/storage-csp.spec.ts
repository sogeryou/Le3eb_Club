import { expect, it } from 'vitest';
import { storageConnectSources } from '../../backend/config/storageCsp.js';
it('allows the precise HTTPS S3 upload origin including a virtual-hosted bucket when configured', () => {
  expect(storageConnectSources('https://account.r2.cloudflarestorage.com', 'avatars', true)).toEqual(['https://account.r2.cloudflarestorage.com']);
  expect(storageConnectSources('https://s3.example.invalid', 'avatars', false)).toEqual(['https://s3.example.invalid', 'https://avatars.s3.example.invalid']);
});
it('does not introduce a wildcard, malformed or insecure production source', () => {
  for (const value of [undefined, '', 'bad-url', 'http://localhost:9000', 'https://*.example.invalid', 'https://user:secret@example.invalid']) {
    expect(storageConnectSources(value, 'fixture', true)).toEqual([]);
  }
});
