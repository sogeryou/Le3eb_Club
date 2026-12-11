import { createHash } from 'node:crypto';
import { readdir, readFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { PutObjectCommand } from '@aws-sdk/client-s3';

export type BackupConfig = {
  enabled: boolean; bucketVisibility: string; publicBaseUrl?: string; prefix: string;
  bucket?: string; accessKeyId?: string; secretAccessKey?: string;
};
export function validateBackupConfig(config: BackupConfig) {
  if (!config.enabled) return;
  if (config.bucketVisibility !== 'private' || config.publicBaseUrl) {
    throw new Error('Snapshot backup requires an explicitly private bucket with no S3_PUBLIC_BASE_URL; disable every R2 public domain/r2.dev first (docs/LAUNCH.md)');
  }
  if (!config.bucket || !config.accessKeyId || !config.secretAccessKey) throw new Error('Snapshot backup requires complete S3 credentials and bucket');
  if (!/^backups(?:\/[a-zA-Z0-9_-]+)+$/.test(config.prefix)) throw new Error('Backup prefix must be inside backups/ with safe path segments');
}

/** Only complete snapshots are read; no state-format changes or local acknowledgement files.
 * Content-addressed immutable keys make retries safe even after a process restart.
 * AWS transport bounds attempts/timeouts; a failed object is retried at the next hourly check.
 */
export function createSnapshotBackup(config: BackupConfig, client: { send(command: PutObjectCommand): Promise<unknown> }) {
  validateBackupConfig(config);
  let running = false;
  return { async sync(directory: string) {
    const result = { uploaded: 0, failed: 0 };
    if (!config.enabled || running) return result;
    running = true;
    try {
      let names: string[];
      try { names = await readdir(directory); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return result; throw error; }
      for (const name of names.filter(name => /^storage-\d{4}-\d{2}-\d{2}\.json$/.test(name)).sort()) {
        try {
          const file = path.join(directory, name);
          if (!(await lstat(file)).isFile()) continue;
          const bytes = await readFile(file);
          JSON.parse(bytes.toString('utf8'));
          const digest = createHash('sha256').update(bytes).digest('hex');
          try {
            await client.send(new PutObjectCommand({ Bucket: config.bucket, Key: `${config.prefix}/${name.slice(0, -5)}/${digest}.json`,
              Body: bytes, ContentType: 'application/json', IfNoneMatch: '*',
            }));
            result.uploaded++;
          } catch (error) {
            if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 412) throw error;
          }
        } catch { result.failed++; }
      }
      return result;
    } finally { running = false; }
  } };
}
