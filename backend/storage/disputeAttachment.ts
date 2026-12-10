import { imageMime } from './avatarUpload.js';
import type { DisputeAttachmentMime } from '../../shared/disputeAttachments.js';

const mp4Brands = new Set(['isom', 'mp41', 'mp42', 'avc1', 'M4V ', 'dash', 'MSNV']);

export function disputeAttachmentMime(bytes: Uint8Array): DisputeAttachmentMime | null {
  const image = imageMime(bytes.subarray(0, 12));
  if (image) return image;

  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.length < 16 || data.toString('latin1', 4, 8) !== 'ftyp') return null;
  const boxSize = data.readUInt32BE(0);
  if (boxSize < 16 || boxSize > data.length || boxSize % 4 !== 0) return null;
  const brand = data.toString('latin1', 8, 12);
  if (brand === 'qt  ') return 'video/quicktime';
  const isMp4 = (value: string) => mp4Brands.has(value) || /^iso[2-9]$/.test(value);
  if (isMp4(brand)) return 'video/mp4';
  for (let offset = 16; offset < boxSize; offset += 4) {
    if (isMp4(data.toString('latin1', offset, offset + 4))) return 'video/mp4';
  }
  return null;
}
