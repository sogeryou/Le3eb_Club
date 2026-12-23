import { privateAttachmentStore } from './privateAttachment.js';

export {
  PRIVATE_IMAGE_MAX_BYTES as REPORT_ATTACHMENT_MAX_BYTES,
  sanitizeAttachmentName as sanitizeReportAttachmentName,
  localEnabled as reportLocalEnabled,
  privateS3Enabled as reportPrivateS3Enabled,
  isStorageAvailable as isReportStorageAvailable,
  type AttachmentVerifyResult as ReportAttachmentVerifyResult,
} from './privateAttachment.js';

export const {
  directory: reportAttachmentDirectory,
  createKey: reportAttachmentKey,
  isOwnedKey: isOwnedReportAttachmentKey,
  isValidKey: isValidReportAttachmentKey,
  writeLocal: writeLocalReportAttachment,
  verify: verifyStoredReportAttachment,
  read: readStoredReportAttachment,
} = privateAttachmentStore('report');
