import { afterEach, expect, it, vi } from 'vitest';
import { createServer } from 'node:http';

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it('bounds retries when an object store keeps listing deleted avatar keys', async () => {
  let lists = 0;
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    res.setHeader('Content-Type', 'application/xml');
    if (req.method === 'GET') {
      expect(url.searchParams.get('prefix')).toBe('uploads/owner/avatars/');
      if (++lists > 10) { res.statusCode = 503; res.end('<Error><Code>Unavailable</Code></Error>'); return; }
      res.end('<ListBucketResult><Contents><Key>uploads/owner/avatars/a.png</Key></Contents></ListBucketResult>');
    } else {
      res.end('<DeleteResult><Deleted><Key>uploads/owner/avatars/a.png</Key></Deleted></DeleteResult>');
    }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Missing fixture address');
  vi.stubEnv('S3_ENDPOINT', `http://127.0.0.1:${address.port}`);
  vi.stubEnv('S3_BUCKET', 'isolated-avatar-fixture');
  vi.stubEnv('S3_ACCESS_KEY_ID', 'isolated-fixture-key');
  vi.stubEnv('S3_SECRET_ACCESS_KEY', 'isolated-fixture-secret');
  vi.stubEnv('S3_FORCE_PATH_STYLE', 'true');
  vi.stubEnv('AWS_MAX_ATTEMPTS', '1');
  vi.resetModules();
  try {
    const { S3ObjectStore } = await import('../../backend/storage/objectStore.js');
    const store = new S3ObjectStore();
    await expect(store.deleteAccountAvatars('owner')).rejects.toThrow();
    expect(lists).toBeLessThanOrEqual(10);
    await expect(store.deleteAccountAvatars('../another-owner')).rejects.toThrow('Invalid avatar owner');
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});

it.each([['with a cover that is kept', true], ['with no cover kept', false]])(
  'removes the voice recordings of a closed account from the local store %s, and leaves other accounts alone', async (_name, keep) => {
    const { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const path = await import('node:path');
    const data = mkdtempSync(path.join(tmpdir(), 'voice-cleanup-'));
    vi.stubEnv('STORAGE_DATA_DIR', data);
    vi.resetModules();
    const file = (owner: string, folder: string, name: string) => path.join(data, 'player-images', 'uploads', owner, folder, name);
    const put = (target: string) => { mkdirSync(path.dirname(target), { recursive: true }); writeFileSync(target, 'synthetic'); };
    try {
      for (const target of [file('voice_owner', 'player_voice', 'a.wav'), file('voice_owner', 'player_cover', 'c.png'),
        file('voice_owner', 'agency_cover', 'keep.png'), file('voice_owner', 'agency_cover', 'drop.png'),
        file('voice_other', 'player_voice', 'b.wav'), file('voice_silent', 'agency_cover', 'keep.png')]) put(target);
      const { purgeAccountAvatars } = await import('../../backend/storage/accountAvatars.js');
      await purgeAccountAvatars('voice_owner', [], new Set(keep ? ['uploads/voice_owner/agency_cover/keep.png'] : []));
      expect(existsSync(file('voice_owner', 'player_voice', 'a.wav'))).toBe(false);
      expect(existsSync(file('voice_owner', 'player_cover', 'c.png'))).toBe(false);
      expect(existsSync(file('voice_owner', 'agency_cover', 'drop.png'))).toBe(false);
      expect(existsSync(file('voice_owner', 'agency_cover', 'keep.png'))).toBe(keep);
      expect(existsSync(file('voice_other', 'player_voice', 'b.wav'))).toBe(true);
      // An account that never recorded anything has no voice folder: that is not an error.
      await purgeAccountAvatars('voice_silent', [], new Set(keep ? ['uploads/voice_silent/agency_cover/keep.png'] : []));
      await purgeAccountAvatars('voice_owner', [], new Set(keep ? ['uploads/voice_owner/agency_cover/keep.png'] : []));
      expect(existsSync(file('voice_other', 'player_voice', 'b.wav'))).toBe(true);
    } finally { rmSync(data, { recursive: true, force: true }); }
  });

it.each([['with a cover that is kept', true], ['with no cover kept', false]])(
  'removes the voice recordings of a closed account from the object store %s, and lists no other account', async (_name, keep) => {
    const listed: string[] = [], deleted: string[] = [];
    const server = createServer((req, res) => {
      const url = new URL(req.url!, 'http://localhost');
      res.setHeader('Content-Type', 'application/xml');
      if (req.method === 'GET') {
        const prefix = url.searchParams.get('prefix')!;
        const first = !listed.includes(prefix);
        listed.push(prefix);
        // The voice folder holds one recording; the cover folder holds the kept cover and an unused one.
        const keys = !first ? [] : prefix.endsWith('/player_voice/') ? [prefix + 'a.wav']
          : prefix.endsWith('/agency_cover/') ? [prefix + 'keep.png', prefix + 'drop.png'] : [];
        res.end(`<ListBucketResult>${keys.map(key => `<Contents><Key>${key}</Key></Contents>`).join('')}</ListBucketResult>`);
        return;
      }
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        const keys = [...body.matchAll(/<Key>([^<]+)<\/Key>/g)].map(match => match[1]);
        deleted.push(...keys);
        res.end(`<DeleteResult>${keys.map(key => `<Deleted><Key>${key}</Key></Deleted>`).join('')}</DeleteResult>`);
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing fixture address');
    vi.stubEnv('S3_ENDPOINT', `http://127.0.0.1:${address.port}`);
    vi.stubEnv('S3_BUCKET', 'isolated-voice-fixture');
    vi.stubEnv('S3_ACCESS_KEY_ID', 'isolated-fixture-key');
    vi.stubEnv('S3_SECRET_ACCESS_KEY', 'isolated-fixture-secret');
    vi.stubEnv('S3_FORCE_PATH_STYLE', 'true');
    vi.stubEnv('AWS_MAX_ATTEMPTS', '1');
    vi.resetModules();
    try {
      const { S3ObjectStore } = await import('../../backend/storage/objectStore.js');
      await new S3ObjectStore().deleteAccountAvatars('owner', new Set(keep ? ['uploads/owner/agency_cover/keep.png'] : []));
      expect(deleted).toContain('uploads/owner/player_voice/a.wav');
      expect(deleted).toContain('uploads/owner/agency_cover/drop.png');
      expect(deleted.includes('uploads/owner/agency_cover/keep.png')).toBe(!keep);
      expect(listed.every(prefix => prefix.startsWith('uploads/owner/'))).toBe(true);
      expect(deleted.every(key => key.startsWith('uploads/owner/'))).toBe(true);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  });
