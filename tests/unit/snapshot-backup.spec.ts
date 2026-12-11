import type { PutObjectCommand } from '@aws-sdk/client-s3';
import { afterEach, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createSnapshotBackup, validateBackupConfig } from '../../backend/storage/snapshotBackup.js';

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
const config = { enabled: true, bucketVisibility: 'private', prefix: 'backups/production', bucket: 'test', accessKeyId: 'mock', secretAccessKey: 'mock' };
const directory = () => { const root = mkdtempSync(path.join(tmpdir(), 'backup-test-')); roots.push(root); return root; };
it('does nothing by default, including no filesystem or client access', async () => {
  const send = vi.fn();
  await createSnapshotBackup({ ...config, enabled: false }, { send }).sync('/nonexistent');
  expect(send).not.toHaveBeenCalled();
});
it.each([
  { bucketVisibility: 'public' }, { bucketVisibility: 'unknown' }, { publicBaseUrl: 'https://images.example.invalid' },
  { prefix: 'uploads' }, { prefix: '../backups' }, { prefix: 'backups/../uploads' }, { secretAccessKey: '' },
])('rejects unsafe or incomplete backup config %j', overrides => {
  expect(() => validateBackupConfig({ ...config, ...overrides })).toThrow();
});
it('sends completed JSON only, with immutable content keys; reruns and process restarts are idempotent', async () => {
  const root = directory();
  writeFileSync(path.join(root, 'storage-2026-12-10.json'), '{"version":1}');
  writeFileSync(path.join(root, 'storage-2026-12-11.json.tmp'), 'partial');
  writeFileSync(path.join(root, 'storage-2026-12-09.json'), 'broken');
  const objects = new Map<string, unknown>();
  const send = vi.fn(async (command: PutObjectCommand) => {
    const { Key, Body } = command.input;
    expect(command.input).toMatchObject({ Bucket: 'test', ContentType: 'application/json', IfNoneMatch: '*' });
    expect(Key).toMatch(/^backups\/production\/storage-2026-12-10\/[a-f0-9]{64}\.json$/);
    if (objects.has(Key)) throw { $metadata: { httpStatusCode: 412 } };
    objects.set(Key, Body);
  });
  const backup = createSnapshotBackup(config, { send });
  expect(await backup.sync(root)).toMatchObject({ uploaded: 1, failed: 1 });
  expect(await backup.sync(root)).toMatchObject({ uploaded: 0, failed: 1 });
  expect(await createSnapshotBackup(config, { send }).sync(root)).toMatchObject({ uploaded: 0, failed: 1 });
  expect(objects.size).toBe(1);
  expect([...objects.values()]).toEqual([Buffer.from('{"version":1}')]);
});
it('retries failed deliveries on the next run and prevents overlapping runs', async () => {
  const root = directory();
  writeFileSync(path.join(root, 'storage-2026-12-10.json'), '{}');
  let release!: () => void;
  const send = vi.fn().mockRejectedValueOnce(new Error('offline')).mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
  const backup = createSnapshotBackup(config, { send });
  expect(await backup.sync(root)).toMatchObject({ failed: 1 });
  const pending = backup.sync(root);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  await backup.sync(root);
  expect(send).toHaveBeenCalledTimes(2);
  release();
  expect(await pending).toMatchObject({ uploaded: 1, failed: 0 });
});
