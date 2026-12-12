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

export const REPORT_ATTACHMENT_MAX_BYTES = AVATAR_MAX_BYTES;

export function reportAttachmentDirectory() {
  return path.join(DATA_DIR, 'report-attachments');
}

export function reportAttachmentKey(userId: string, mime: AvatarMime) {
  return `uploads/${userId}/reports/${randomBytes(16).toString('hex')}.${extensions[mime]}`;
}

export function isOwnedReportAttachmentKey(key: string, userId: string) {
  const prefix = `uploads/${userId}/reports/`;
  return /^[a-zA-Z0-9_-]+$/.test(userId) && key.startsWith(prefix) &&
    /^[a-f0-9]{32}\.(jpg|png|webp)$/.test(key.slice(prefix.length));
}

export function isValidReportAttachmentKey(key: string) {
  return /^uploads\/[a-zA-Z0-9_-]+\/reports\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(key);
}

export function sanitizeReportAttachmentName(raw?: string): string | undefined {
  if (!raw) return undefined;
  // Strip control and bidi-override characters from user-supplied filenames.
  // eslint-disable-next-line no-control-regex
  const clean = raw.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 160);
  return clean || undefined;
}

export function reportLocalEnabled() {
  const env = loadEnv();
  return (env.NODE_ENV !== 'production' || env.STAGING_MODE === 'true') && resolveObjectStore() instanceof DevObjectStore;
}

export function reportPrivateS3Enabled() {
  const env = loadEnv();
  return resolveObjectStore() instanceof S3ObjectStore && env.S3_BUCKET_VISIBILITY === 'private' && !env.S3_PUBLIC_BASE_URL;
}

export function isReportStorageAvailable() {
  return reportLocalEnabled() || reportPrivateS3Enabled();
}

export async function writeLocalReportAttachment(key: string, bytes: Buffer) {
  const target = path.join(reportAttachmentDirectory(), key);
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  await writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
}

export type ReportAttachmentVerifyResult =
  | { ok: true; mime: AvatarMime; reason?: undefined }
  | { ok: false; reason: 'forbidden' | 'unavailable' | 'unverified'; mime?: undefined };

export async function verifyStoredReportAttachment(ownerId: string, key: string): Promise<ReportAttachmentVerifyResult> {
  if (!isOwnedReportAttachmentKey(key, ownerId)) {
    return { ok: false, reason: 'forbidden' };
  }
  const store = resolveObjectStore();
  if (store instanceof S3ObjectStore) {
    if (!reportPrivateS3Enabled()) return { ok: false, reason: 'unavailable' };
    try {
      const mime = await store.verifyPrivateImage(key);
      return mime ? { ok: true, mime } : { ok: false, reason: 'unverified' };
    } catch {
      return { ok: false, reason: 'unverified' };
    }
  }
  if (!reportLocalEnabled()) return { ok: false, reason: 'unavailable' };
  try {
    const bytes = await readFile(path.join(reportAttachmentDirectory(), key));
    const mime = imageMime(bytes);
    if (!bytes.length || bytes.length > REPORT_ATTACHMENT_MAX_BYTES || !matchesAvatarMime(key, mime)) {
      return { ok: false, reason: 'unverified' };
    }
    return { ok: true, mime };
  } catch {
    return { ok: false, reason: 'unverified' };
  }
}

export async function readStoredReportAttachment(key: string, expectedMime: AvatarMime): Promise<{ bytes: Buffer; mime: AvatarMime } | null> {
  if (!isValidReportAttachmentKey(key) || !isAvatarMime(expectedMime) || !matchesAvatarMime(key, expectedMime)) {
    return null;
  }
  const store = resolveObjectStore();
  if (store instanceof S3ObjectStore) {
    if (!reportPrivateS3Enabled()) return null;
    try {
      const file = await store.readPrivateImage(key);
      if (!file || file.mime !== expectedMime) return null;
      return file;
    } catch {
      return null;
    }
  }
  if (!reportLocalEnabled()) return null;
  try {
    const bytes = await readFile(path.join(reportAttachmentDirectory(), key));
    const mime = imageMime(bytes);
    if (!bytes.length || bytes.length > REPORT_ATTACHMENT_MAX_BYTES || mime !== expectedMime || !matchesAvatarMime(key, mime)) {
      return null;
    }
    return { bytes, mime };
  } catch {
    return null;
  }
}
