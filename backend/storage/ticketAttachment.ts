import { privateAttachmentStore } from './privateAttachment.js';

export {
  PRIVATE_IMAGE_MAX_BYTES as TICKET_ATTACHMENT_MAX_BYTES,
  sanitizeAttachmentName,
  localEnabled as ticketLocalEnabled,
  privateS3Enabled as ticketPrivateS3Enabled,
  isStorageAvailable as isTicketStorageAvailable,
  type AttachmentVerifyResult as TicketAttachmentVerifyResult,
} from './privateAttachment.js';

export const {
  directory: ticketAttachmentDirectory,
  createKey: ticketAttachmentKey,
  isOwnedKey: isOwnedTicketAttachmentKey,
  isValidKey: isValidTicketAttachmentKey,
  writeLocal: writeLocalTicketAttachment,
  verify: verifyStoredTicketAttachment,
  read: readStoredTicketAttachment,
} = privateAttachmentStore('ticket');
