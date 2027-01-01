import { createServer } from 'node:http';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { VOICE_MAX_BYTES, VOICE_MIME } from '../../shared/voiceGreeting.js';
import { sampleVoice } from '../helpers/voiceFixture.js';

const config = vi.hoisted(() => ({
  NODE_ENV: 'production',
  STAGING_MODE: 'false',
  S3_BUCKET: 'fixture-voice',
  S3_ACCESS_KEY_ID: 'mock',
  S3_SECRET_ACCESS_KEY: 'mock-secret',
  S3_FORCE_PATH_STYLE: true,
  S3_REGION: 'auto',
  S3_BUCKET_VISIBILITY: 'private',
  S3_ENDPOINT: '',
  S3_PUBLIC_BASE_URL: undefined as string | undefined,
}));
vi.mock('../../backend/config/env.js', () => ({ loadEnv: () => config }));

const { S3ObjectStore } = await import('../../backend/storage/objectStore.js');
const { deleteVoices, readVoice, sweepVoices, voiceKey, voiceStorageAvailable } = await import('../../backend/storage/playerVoice.js');

/** A private bucket that speaks just enough S3: put, head, get, list by prefix, delete many. */
const objects = new Map<string, { bytes: Buffer; mime: string; modifiedAt: number }>();
let endpoint: ReturnType<typeof createServer>;

beforeAll(async () => {
  endpoint = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    const signed = req.headers.authorization?.startsWith('AWS4-HMAC-SHA256 ') || (req.method === 'PUT' && url.searchParams.has('X-Amz-Signature'));
    if (!signed) { res.writeHead(403).end(); return; }
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    const key = decodeURIComponent(url.pathname.replace(/^\/fixture-voice\/?/, ''));
    if (req.method === 'GET' && url.searchParams.get('list-type') === '2') {
      const prefix = url.searchParams.get('prefix') ?? '';
      const rows = [...objects].filter(([name]) => name.startsWith(prefix))
        .map(([name, value]) => `<Contents><Key>${name}</Key><LastModified>${new Date(value.modifiedAt).toISOString()}</LastModified></Contents>`).join('');
      res.writeHead(200, { 'Content-Type': 'application/xml' }).end(`<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>${rows}</ListBucketResult>`);
      return;
    }
    if (req.method === 'POST' && url.searchParams.has('delete')) {
      for (const match of body.toString().matchAll(/<Key>([^<]+)<\/Key>/g)) objects.delete(match[1]);
      res.writeHead(200, { 'Content-Type': 'application/xml' }).end('<?xml version="1.0"?><DeleteResult></DeleteResult>');
      return;
    }
    if (req.method === 'PUT') {
      if (objects.has(key) && req.headers['if-none-match'] === '*') { res.writeHead(412).end(); return; }
      objects.set(key, { bytes: body, mime: String(req.headers['content-type']), modifiedAt: Date.now() });
      res.writeHead(200, { ETag: '"voice"' }).end();
      return;
    }
    const object = objects.get(key);
    if (!object) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': object.mime, ETag: '"voice"', 'Content-Length': object.bytes.length });
    res.end(req.method === 'HEAD' ? undefined : object.bytes);
  });
  await new Promise<void>(resolve => endpoint.listen(0, '127.0.0.1', resolve));
  config.S3_ENDPOINT = `http://127.0.0.1:${(endpoint.address() as { port: number }).port}`;
});
afterAll(async () => { await new Promise(resolve => endpoint.close(resolve)); });

async function upload(userId: string, bytes: Buffer) {
  const key = voiceKey(userId);
  const signed = await new S3ObjectStore().presignPut(key, VOICE_MIME, VOICE_MAX_BYTES, true);
  expect(signed.url).toContain('X-Amz-Signature');
  const res = await fetch(signed.url, { method: 'PUT', headers: { 'Content-Type': VOICE_MIME, ...signed.headers }, body: bytes });
  expect(res.status).toBe(200);
  return key;
}

it('reads back a signed upload and judges it by its bytes, not by what the uploader called it', async () => {
  expect(voiceStorageAvailable()).toBe(true);
  const good = await upload('user_a', sampleVoice(8));
  expect((await readVoice(good, 'user_a'))?.voice).toMatchObject({ durationSec: 8, sampleRate: 16000 });
  // Another account's key, a missing object, and content that is not a greeting.
  expect(await readVoice(good, 'user_b')).toBeNull();
  expect(await readVoice(voiceKey('user_a'), 'user_a')).toBeNull();
  expect(await readVoice(await upload('user_a', sampleVoice(2)), 'user_a')).toBeNull();
  expect(await readVoice(await upload('user_a', Buffer.concat([Buffer.from('ID3'), Buffer.alloc(4096)])), 'user_a')).toBeNull();
  // Larger than allowed: refused from the object size, before any download.
  expect(await readVoice(await upload('user_a', Buffer.alloc(VOICE_MAX_BYTES + 1)), 'user_a')).toBeNull();
});

it('never reads a greeting out of a bucket that is not private', async () => {
  const key = await upload('user_c', sampleVoice(6));
  config.S3_PUBLIC_BASE_URL = 'https://cdn.example.invalid';
  try {
    expect(voiceStorageAvailable()).toBe(false);
    expect(await readVoice(key, 'user_c')).toBeNull();
  } finally {
    config.S3_PUBLIC_BASE_URL = undefined;
  }
  expect(await readVoice(key, 'user_c')).not.toBeNull();
});

it('deletes named recordings, and sweeps only old uploads nothing refers to', async () => {
  objects.clear();
  const [kept, stale, fresh] = [await upload('user_d', sampleVoice(6)), await upload('user_d', sampleVoice(6)), await upload('user_d', sampleVoice(6))];
  const other = await upload('user_e', sampleVoice(6));
  const old = Date.now() - 25 * 60 * 60 * 1000;
  objects.get(kept)!.modifiedAt = old;
  objects.get(stale)!.modifiedAt = old;
  objects.get(other)!.modifiedAt = old;
  await sweepVoices('user_d', new Set([kept]));
  expect([...objects.keys()].sort()).toEqual([kept, fresh, other].sort());
  await deleteVoices([kept, 'uploads/user_d/avatars/' + 'a'.repeat(32) + '.png']);
  expect([...objects.keys()].sort()).toEqual([fresh, other].sort());
});
