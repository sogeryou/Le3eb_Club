import { ticketCopy, type TicketCopy } from '@shared/ticketCopy';
import { useI18n } from '../i18n/I18nProvider';

export * from '@shared/ticketCopy';

export function useTicketCopy() {
  const { locale } = useI18n();
  return ticketCopy[locale];
}

export function localizeTicketError(error: unknown, copy: TicketCopy): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (message.includes('TICKET_ALREADY_RESOLVED')) return copy.alreadyResolvedError;
  if (message.includes('TICKET_STORAGE_UNAVAILABLE')) return copy.storageUnavailableError;
  if (message.includes('UPLOAD_MIME_INVALID') || message.includes('TICKET_ATTACHMENT_UNVERIFIED')) return copy.invalidFileError;
  if (message.includes('TICKET_UPLOAD_FAILED')) return copy.uploadFailedError;
  return copy.genericError;
}
