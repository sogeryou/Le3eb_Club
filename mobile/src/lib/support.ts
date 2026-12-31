import { ticketCopy, type TicketCopy } from '../../../shared/ticketCopy';
import { agencyAr, agencyEn, agencyTr } from '../../../shared/agencyMessages';
import type { InboxNotification } from '../../../shared/tickets';
import { moderationCopy } from '../../../shared/moderationCopy';
import { MobileApiError } from './client';
import type { MobileLocale } from './locale';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

export const supportCopy = (locale: MobileLocale): TicketCopy => ticketCopy[locale];
export const supportLimits = { images: 3, subjectMax: 200, bodyMax: 5000, reportMax: 1000 } as const;
export const ticketCategories = ['RECHARGE', 'WITHDRAWAL', 'ORDER', 'REGISTRATION', 'PRIVATE_MESSAGE', 'GIFTING', 'LAG'] as const;
export const reportTypes = ['PORNOGRAPHY', 'HARASSMENT', 'OFFLINE_TRANSACTION', 'FRAUD', 'OTHER'] as const;
export type ReportType = typeof reportTypes[number];

/** The sentence for a failed support request. API codes are never shown. */
export function ticketProblem(error: unknown, copy: TicketCopy): string {
  const code = error instanceof MobileApiError ? error.code : '';
  if (code === 'TICKET_ALREADY_RESOLVED') return copy.alreadyResolvedError;
  if (code === 'TICKET_STORAGE_UNAVAILABLE' || code === 'REPORT_STORAGE_UNAVAILABLE') return copy.storageUnavailableError;
  if (code === 'UPLOAD_INVALID' || code === 'UPLOAD_MIME_INVALID' || code === 'TICKET_ATTACHMENT_UNVERIFIED' || code === 'REPORT_ATTACHMENTS_INVALID') return copy.invalidFileError;
  if (code === 'UPLOAD_FAILED' || code === 'UPLOAD_LOCATION_INVALID') return copy.uploadFailedError;
  return copy.genericError;
}
/** The reason sent with a report: the chosen type, then the reporter's own words. The web sends the same text. */
export function reportReason(typeLabel: string, description: string) {
  const text = description.trim();
  return (text ? typeLabel + ': ' + text : typeLabel).slice(0, supportLimits.reportMax);
}
export function reportProblemKey(error: unknown): MobileMessageKey {
  const code = error instanceof MobileApiError ? error.code : '';
  return code === 'REPORT_TARGET_UNAVAILABLE' ? 'mobile.reportUnavailable' : 'mobile.reportFailed';
}

type Notice = Exclude<InboxNotification, { kind: 'ORDER_CHANGED' }>;
export type NoticeView = { title: string; preview?: string; open?: { pathname: '/support/[id]'; params: { id: string } } | { pathname: '/community/[id]'; params: { id: string } } | '/player' | '/agency' };
/** How one system notice reads and where it leads. A kind this app has no words for is left out. */
export function noticeView(locale: MobileLocale, item: Notice): NoticeView | null {
  const copy = ticketCopy[locale];
  if (Object.hasOwn(copy.systemNotificationTitles, item.kind)) {
    const title = copy.systemNotificationTitles[item.kind as keyof TicketCopy['systemNotificationTitles']];
    if (item.content) {
      // Removal and appeal results open the author's own content, where they can appeal.
      const moderation = moderationCopy(locale);
      const reason = item.kind === 'CONTENT_REMOVED' && item.content.reasonCode ? `${moderation.reasonLabel}: ${moderation.takedownReasons[item.content.reasonCode]}` : '';
      return { title, preview: [reason, item.content.excerpt].filter(Boolean).join(' · ') || undefined, open: { pathname: '/community/[id]', params: { id: item.content.postId } } };
    }
    if (item.kind === 'PLAYER_VOICE_REMOVED') return { title, preview: item.preview, open: '/player' };
    return { title, preview: item.preview, ...(item.ticketId ? { open: { pathname: '/support/[id]' as const, params: { id: item.ticketId } } } : {}) };
  }
  const key = 'agency.notice.' + item.kind;
  const agency = { en: agencyEn, ar: agencyAr, tr: agencyTr }[locale] as Record<string, string>;
  if (!Object.hasOwn(agency, key)) return null;
  return { title: agency[key], open: item.kind.startsWith('PLAYER_APPLICATION_') && item.kind !== 'PLAYER_APPLICATION_SUBMITTED' ? '/player' : '/agency' };
}
