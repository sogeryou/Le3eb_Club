import type { Locale } from './locale';

/** What the reader is told when the server refuses an action with one of these codes. */
const RESTRICTION_COPY: Record<string, Record<Locale, string>> = {
  REVIEW_RATING_INVALID: {
    en: 'Choose a rating from 1 to 5 stars.',
    ar: 'اختر تقييماً من 1 إلى 5 نجوم.',
    tr: '1 ile 5 yıldız arasında bir puan seçin.',
  },
  REPORT_TARGET_UNAVAILABLE: {
    en: 'This can no longer be reported. It may have been removed.',
    ar: 'لم يعد الإبلاغ عن هذا ممكناً. ربما تمت إزالته.',
    tr: 'Bu artık şikâyet edilemiyor. Kaldırılmış olabilir.',
  },
  ORDER_ACTION_BLOCKED: {
    en: 'Your account cannot place or accept orders right now.',
    ar: 'لا يمكن لحسابك إنشاء الطلبات أو قبولها حالياً.',
    tr: 'Hesabınız şu anda sipariş veremez veya kabul edemez.',
  },
  COMMUNITY_RESTRICTED: {
    en: 'Your account cannot post or comment right now.',
    ar: 'لا يمكن لحسابك النشر أو التعليق حالياً.',
    tr: 'Hesabınız şu anda gönderi paylaşamaz veya yorum yapamaz.',
  },
  RECHARGE_ACTION_BLOCKED: {
    en: 'Your account cannot recharge right now.',
    ar: 'لا يمكن لحسابك شحن الرصيد حالياً.',
    tr: 'Hesabınız şu anda yükleme yapamaz.',
  },
};

/** The message for a refused action, or null when the error is not one of the restriction codes. */
export function restrictionMessage(locale: Locale, error: unknown): string | null {
  const code = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return RESTRICTION_COPY[code]?.[locale] ?? null;
}

export const RESTRICTION_CODES = Object.keys(RESTRICTION_COPY);
