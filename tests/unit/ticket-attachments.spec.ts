import { describe, expect, it } from 'vitest';
import {
  isOwnedTicketAttachmentKey,
  isValidTicketAttachmentKey,
  sanitizeAttachmentName,
  ticketAttachmentKey,
} from '../../backend/storage/ticketAttachment.js';
import { TICKET_CATEGORIES } from '../../shared/tickets.js';
import { formatTicketSubject, localizeTicketError, ticketCopy } from '../../client/original/ticketCopy.js';

describe('ticket attachment storage helpers', () => {
  it('generates and validates owner-scoped ticket attachment keys only', () => {
    const key = ticketAttachmentKey('user_42', 'image/png');
    expect(key).toMatch(/^uploads\/user_42\/tickets\/[a-f0-9]{32}\.png$/);
    expect(isOwnedTicketAttachmentKey(key, 'user_42')).toBe(true);
    expect(isOwnedTicketAttachmentKey(key, 'user_420')).toBe(false);
    expect(isOwnedTicketAttachmentKey(key, 'other')).toBe(false);
    expect(isValidTicketAttachmentKey(key)).toBe(true);

    const rejected = [
      'uploads/user_42/avatars/0123456789abcdef0123456789abcdef.png',
      'uploads/user_42/tickets/../secret.png',
      'uploads/user_42/tickets/0123456789abcdef0123456789abcdef.svg',
      'backups/storage/storage-2026-12-11.json',
      'uploads/user_42/tickets/short.jpg',
    ];
    for (const candidate of rejected) {
      expect(isOwnedTicketAttachmentKey(candidate, 'user_42'), candidate).toBe(false);
      expect(isValidTicketAttachmentKey(candidate), candidate).toBe(false);
    }
  });

  it('sanitizes control and bidi-override characters from attachment filenames', () => {
    expect(sanitizeAttachmentName('  proof\u202e\u0000name.png  ')).toBe('proofname.png');
    expect(sanitizeAttachmentName('   ')).toBeUndefined();
    expect(sanitizeAttachmentName('a'.repeat(200))?.length).toBe(160);
  });
});

describe('trilingual ticket UI copy', () => {
  it('covers en, ar, and tr completely with no empty values or CJK strings', () => {
    const cjk = /[\u4e00-\u9fff]/;
    const baseKeys = Object.keys(ticketCopy.en).sort();
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const dict = ticketCopy[locale];
      expect(Object.keys(dict).sort(), locale).toEqual(baseKeys);
      for (const [key, value] of Object.entries(dict)) {
        if (typeof value === 'string') {
          expect(value.trim(), `${locale}.${key}`).not.toBe('');
          expect(cjk.test(value), `${locale}.${key} contains CJK`).toBe(false);
        }
      }
      for (const category of TICKET_CATEGORIES) {
        expect(formatTicketSubject(category, dict).trim(), `${locale}.${category}`).not.toBe('');
        expect(cjk.test(formatTicketSubject(category, dict))).toBe(false);
      }
      for (const status of ['OPEN', 'ASSIGNED', 'RESOLVED'] as const) {
        expect(dict.statuses[status].trim(), `${locale}.${status}`).not.toBe('');
        expect(cjk.test(dict.statuses[status])).toBe(false);
      }
      expect(localizeTicketError(new Error('TICKET_ALREADY_RESOLVED'), dict)).toBe(dict.alreadyResolvedError);
      expect(localizeTicketError(new Error('TICKET_STORAGE_UNAVAILABLE'), dict)).toBe(dict.storageUnavailableError);
      expect(localizeTicketError(new Error('UPLOAD_MIME_INVALID'), dict)).toBe(dict.invalidFileError);
      expect(localizeTicketError(new Error('SOMETHING_UNEXPECTED'), dict)).toBe(dict.genericError);
    }
    expect(formatTicketSubject('Custom subject', ticketCopy.ar)).toBe('Custom subject');
  });
});
