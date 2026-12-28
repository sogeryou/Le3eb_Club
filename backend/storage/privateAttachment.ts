import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnv } from '../config/env.js';
import { DATA_DIR } from '../state/jsonState.js';
import { AVATAR_MAX_BYTES, imageMime, isAvatarMime, matchesAvatarMime, type AvatarMime } from './avatarUpload.js';
import { DevObjectStore, S3ObjectStore, resolveObjectStore } from './objectStore.js';

const extensions: Record<AvatarMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const PRIVATE_IMAGE_MAX_BYTES = AVATAR_MAX_BYTES;

export function sanitizeAttachmentName(raw?: string): string | undefined {
  if (!raw) return undefined;
  // Strip control and bidi-override characters from user-supplied filenames.
  // eslint-disable-next-line no-control-regex
  const clean = raw.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 160);
  return clean || undefined;
}

export function localEnabled() {
  const env = loadEnv();
  return (env.NODE_ENV !== 'production' || env.STAGING_MODE === 'true') && resolveObjectStore() instanceof DevObjectStore;
}

export function privateS3Enabled() {
  const env = loadEnv();
  return resolveObjectStore() instanceof S3ObjectStore && env.S3_BUCKET_VISIBILITY === 'private' && !env.S3_PUBLIC_BASE_URL;
}

export function isStorageAvailable() {
  return localEnabled() || privateS3Enabled();
}

export type AttachmentVerifyResult =
  | { ok: true; mime: AvatarMime; reason?: undefined }
  | { ok: false; reason: 'forbidden' | 'unavailable' | 'unverified'; mime?: undefined };

// Share verification and storage policy, never the key or local file namespace.
export function privateAttachmentStore(purpose: 'ticket' | 'report') {
  function directory() {
    return path.join(DATA_DIR, purpose + '-attachments');
  }

  function createKey(userId: string, mime: AvatarMime) {
    return `uploads/${userId}/${purpose}s/${randomBytes(16).toString('hex')}.${extensions[mime]}`;
  }

  function isOwnedKey(key: string, userId: string) {
    const prefix = `uploads/${userId}/${purpose}s/`;
    return /^[a-zA-Z0-9_-]+$/.test(userId) && key.startsWith(prefix) &&
      /^[a-f0-9]{32}\.(jpg|png|webp)$/.test(key.slice(prefix.length));
  }

  function isValidKey(key: string) {
    return isOwnedKey(key, key.split('/')[1] ?? '');
  }

  async function writeLocal(key: string, bytes: Buffer) {
    if (!isValidKey(key) || bytes.length > PRIVATE_IMAGE_MAX_BYTES || !matchesAvatarMime(key, imageMime(bytes))) {
      throw Error('Invalid private attachment');
    }
    const target = path.join(directory(), key);
    await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
    await writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
  }

  async function verify(ownerId: string, key: string): Promise<AttachmentVerifyResult> {
    if (!isOwnedKey(key, ownerId)) {
      return { ok: false, reason: 'forbidden' };
    }
    const store = resolveObjectStore();
    if (store instanceof S3ObjectStore) {
      if (!privateS3Enabled()) return { ok: false, reason: 'unavailable' };
      try {
        const mime = await store.verifyPrivateImage(key);
        return mime ? { ok: true, mime } : { ok: false, reason: 'unverified' };
      } catch {
        return { ok: false, reason: 'unverified' };
      }
    }
    if (!localEnabled()) return { ok: false, reason: 'unavailable' };
    try {
      const bytes = await readFile(path.join(directory(), key));
      const mime = imageMime(bytes);
      if (!bytes.length || bytes.length > PRIVATE_IMAGE_MAX_BYTES || !matchesAvatarMime(key, mime)) {
        return { ok: false, reason: 'unverified' };
      }
      return { ok: true, mime };
    } catch {
      return { ok: false, reason: 'unverified' };
    }
  }

  async function read(key: string, expectedMime: AvatarMime): Promise<{ bytes: Buffer; mime: AvatarMime } | null> {
    if (!isValidKey(key) || !isAvatarMime(expectedMime) || !matchesAvatarMime(key, expectedMime)) {
      return null;
    }
    const store = resolveObjectStore();
    if (store instanceof S3ObjectStore) {
      if (!privateS3Enabled()) return null;
      try {
        const file = await store.readPrivateImage(key);
        if (!file || file.mime !== expectedMime) return null;
        return file;
      } catch {
        return null;
      }
    }
    if (!localEnabled()) return null;
    try {
      const bytes = await readFile(path.join(directory(), key));
      const mime = imageMime(bytes);
      if (!bytes.length || bytes.length > PRIVATE_IMAGE_MAX_BYTES || mime !== expectedMime || !matchesAvatarMime(key, mime)) {
        return null;
      }
      return { bytes, mime };
    } catch {
      return null;
    }
  }

  return { directory, createKey, isOwnedKey, isValidKey, writeLocal, verify, read };
}
