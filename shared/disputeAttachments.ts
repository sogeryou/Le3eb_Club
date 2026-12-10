const MiB = 1024 * 1024;

export const disputeAttachmentLimit = 3;
const maxImageSize = 5 * MiB;
export const maxDisputeVideoMb = 200;
export const maxDisputeVideoSize = maxDisputeVideoMb * MiB;
export const disputeAttachmentSizes = {
  'image/jpeg': maxImageSize,
  'image/png': maxImageSize,
  'image/webp': maxImageSize,
  'video/mp4': maxDisputeVideoSize,
  'video/quicktime': maxDisputeVideoSize,
} as const;

export type DisputeAttachmentMime = keyof typeof disputeAttachmentSizes;

export function isDisputeAttachmentMime(value: string): value is DisputeAttachmentMime {
  return Object.hasOwn(disputeAttachmentSizes, value);
}
