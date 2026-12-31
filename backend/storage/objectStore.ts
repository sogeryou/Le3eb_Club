import { S3Client, PutObjectCommand, HeadBucketCommand, HeadObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { loadEnv } from '../config/env.js';
import { AVATAR_MAX_BYTES, imageMime, matchesAvatarMime } from './avatarUpload.js';

const ACCOUNT_FOLDER = /^uploads\/[a-zA-Z0-9_-]+\/[a-z_]+\/$/;
const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VIDEO_MIME = new Set(['video/mp4']);

export interface SignedUpload {
  url: string;
  key: string;
  maxBytes: number;
  mime: string;
  headers?: Record<string, string>;
}

export interface IObjectStore {
  presignPut(key: string, mime: string, maxBytes: number): Promise<SignedUpload>;
  ping(): Promise<boolean>;
}

export const applicationAvatarUrl = (key: string) => '/api/uploads/avatar/' + key.split('/').map(encodeURIComponent).join('/');

export class S3ObjectStore implements IObjectStore {
  private client: S3Client;
  private bucket: string;
  constructor() {
    const env = loadEnv();
    if (!env.S3_BUCKET) throw new Error('S3_BUCKET required');
    this.bucket = env.S3_BUCKET;
    this.client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT || undefined,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      maxAttempts: 3,
      requestHandler: { connectionTimeout: 3000, requestTimeout: 10000 },
      credentials: env.S3_ACCESS_KEY_ID
        ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY || '' }
        : undefined,
    });
  }

  async presignPut(key: string, mime: string, maxBytes: number, immutable = false): Promise<SignedUpload> {
    const cmd = new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: mime, IfNoneMatch: immutable ? '*' : undefined });
    const url = await getSignedUrl(this.client, cmd, { expiresIn: 900, signableHeaders: immutable ? new Set(['content-type', 'if-none-match']) : undefined });
    return { url, key, maxBytes, mime, ...(immutable ? { headers: { 'If-None-Match': '*' } } : {}) };
  }

  async ping() {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return true;
    } catch {
      return false;
    }
  }

  async verifyPrivateImage(key: string) {
    const env = loadEnv();
    if (env.S3_BUCKET_VISIBILITY !== 'private' || env.S3_PUBLIC_BASE_URL) return null;
    const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!head.ContentLength || head.ContentLength > AVATAR_MAX_BYTES || !matchesAvatarMime(key, head.ContentType)) return null;
    const part = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: 'bytes=0-11', IfMatch: head.ETag }));
    if (!part.Body || imageMime(await part.Body.transformToByteArray()) !== head.ContentType) return null;
    return head.ContentType;
  }

  async readPrivateImage(key: string) {
    const env = loadEnv();
    if (env.S3_BUCKET_VISIBILITY !== 'private' || env.S3_PUBLIC_BASE_URL) return null;
    return this.readAvatar(key);
  }

  async verifiedAvatarUrl(key: string) {
    const base = loadEnv().S3_PUBLIC_BASE_URL;
    if (base && new URL(base).protocol !== 'https:') return null;
    if (!base && loadEnv().S3_BUCKET_VISIBILITY !== 'private') return null;
    const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!head.ContentLength || head.ContentLength > AVATAR_MAX_BYTES || !matchesAvatarMime(key, head.ContentType)) return null;
    const part = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: 'bytes=0-11', IfMatch: head.ETag }));
    if (!part.Body || imageMime(await part.Body.transformToByteArray()) !== head.ContentType) return null;
    return base ? `${base.replace(/\/+$/, '')}/${key}` : applicationAvatarUrl(key);
  }

  async readAvatar(key: string) {
    const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!head.ContentLength || head.ContentLength > AVATAR_MAX_BYTES || !matchesAvatarMime(key, head.ContentType)) return null;
    const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key, IfMatch: head.ETag }));
    if (!response.Body) return null;
    const bytes = await response.Body.transformToByteArray();
    if (bytes.length > AVATAR_MAX_BYTES || imageMime(bytes) !== head.ContentType) return null;
    return { bytes: Buffer.from(bytes), mime: head.ContentType };
  }

  async storeRegistrationAvatar(key: string, bytes: Buffer, mime: string) {
    const base = loadEnv().S3_PUBLIC_BASE_URL;
    if ((base && new URL(base).protocol !== 'https:') || (!base && loadEnv().S3_BUCKET_VISIBILITY !== 'private')) throw new Error('Avatar storage is not configured');
    await this.client.send(new PutObjectCommand({
      Bucket: this.bucket, Key: key, ContentType: mime, Body: bytes, IfNoneMatch: '*',
    }));
    return base ? `${base.replace(/\/+$/, '')}/${key}` : applicationAvatarUrl(key);
  }

  /** Whole private object, refused when missing, empty or larger than `maxBytes`. */
  async readPrivateObject(key: string, maxBytes: number) {
    const env = loadEnv();
    if (env.S3_BUCKET_VISIBILITY !== 'private' || env.S3_PUBLIC_BASE_URL) return null;
    const head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!head.ContentLength || head.ContentLength > maxBytes) return null;
    const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key, IfMatch: head.ETag }));
    if (!response.Body) return null;
    const bytes = Buffer.from(await response.Body.transformToByteArray());
    return bytes.length && bytes.length <= maxBytes ? bytes : null;
  }

  async deleteKeys(keys: string[]) {
    if (!keys.length) return;
    const result = await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys.map(Key => ({ Key })) } }),
      { abortSignal: AbortSignal.timeout(10_000) });
    if (result.Errors?.length) throw Error('Object cleanup incomplete');
  }

  /** One page (up to 1000) of the objects under a prefix. */
  async listPrefix(prefix: string) {
    const listed = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, MaxKeys: 1000 }),
      { abortSignal: AbortSignal.timeout(10_000) });
    return (listed.Contents ?? []).flatMap(object => object.Key?.startsWith(prefix)
      ? [{ key: object.Key, modifiedAt: object.LastModified?.getTime() ?? 0 }] : []);
  }

  async deleteAccountAvatars(userId: string, retained = new Set<string>()) {
    if (!/^[a-zA-Z0-9_-]+$/.test(userId)) throw Error('Invalid avatar owner');
    for (const folder of ['avatars', 'agency_cover', 'player_cover', 'player_game_screenshot', 'player_voice']) {
      await this.deleteAccountImages(`uploads/${userId}/${folder}/`, retained);
    }
  }

  /** Retention purge: one folder of one account, for example `uploads/<id>/tickets/`. */
  async deleteAccountFolder(prefix: string, retained = new Set<string>()) {
    if (!ACCOUNT_FOLDER.test(prefix)) throw Error('Invalid account folder');
    await this.deleteAccountImages(prefix, retained);
  }

  async countAccountFolder(prefix: string, retained = new Set<string>()) {
    if (!ACCOUNT_FOLDER.test(prefix)) throw Error('Invalid account folder');
    let total = 0, startAfter: string | undefined;
    for (let batch = 0; batch < 10; batch++) {
      const listed = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, MaxKeys: 1000, StartAfter: startAfter }),
        { abortSignal: AbortSignal.timeout(10_000) });
      total += (listed.Contents ?? []).filter(object => object.Key?.startsWith(prefix) && !retained.has(object.Key)).length;
      if (!listed.IsTruncated) return total;
      startAfter = listed.Contents?.at(-1)?.Key;
    }
    return total;
  }

  /** Deleting a key that is already gone succeeds, so a repeated purge is safe. */
  async deleteObjects(keys: string[]) {
    for (let i = 0; i < keys.length; i += 1000) {
      const result = await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket,
        Delete: { Objects: keys.slice(i, i + 1000).map(Key => ({ Key })) } }), { abortSignal: AbortSignal.timeout(10_000) });
      if (result.Errors?.length) throw Error('Object cleanup incomplete');
    }
  }

  private async deleteAccountImages(prefix: string, retained: Set<string>) {
    // A stale listing or a huge prefix must not monopolize this retry worker.
    let startAfter: string | undefined;
    for (let batch = 0; batch < 10; batch++) {
      const listed = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, MaxKeys: 1000, StartAfter: startAfter }),
        { abortSignal: AbortSignal.timeout(10_000) });
      const keys = (listed.Contents ?? []).flatMap(object => object.Key?.startsWith(prefix) && !retained.has(object.Key) ? [{ Key: object.Key }] : []);
      if (!keys.length) {
        if (!listed.IsTruncated) return;
        startAfter = listed.Contents?.at(-1)?.Key;
        continue;
      }
      const result = await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys } }),
        { abortSignal: AbortSignal.timeout(10_000) });
      if (result.Errors?.length) throw Error('Avatar cleanup incomplete');
    }
    throw Error('Avatar cleanup requires another batch');
  }
}

export class DevObjectStore implements IObjectStore {
  async presignPut(key: string, mime: string, maxBytes: number) {
    return { url: `/api/uploads/dev-put?key=${encodeURIComponent(key)}`, key, maxBytes, mime };
  }
  async ping() {
    return true;
  }
}

export function resolveObjectStore(): IObjectStore {
  const env = loadEnv();
  if (env.S3_BUCKET && env.S3_ACCESS_KEY_ID) return new S3ObjectStore();
  return new DevObjectStore();
}

export function validateUploadMime(mime: string, kind: 'image' | 'video') {
  if (kind === 'image' && IMAGE_MIME.has(mime)) return { ok: true, maxBytes: 5 * 1024 * 1024 };
  if (kind === 'video' && VIDEO_MIME.has(mime)) return { ok: true, maxBytes: 100 * 1024 * 1024 };
  return { ok: false, maxBytes: 0 };
}
