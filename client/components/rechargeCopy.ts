import type { Locale } from '../i18n/locale';
import { restrictionMessage } from '../i18n/restrictionCopy';

/** What the wallet says about a recharge. API error codes and browser network errors are never shown as they arrive. */
export const rechargeCopy = {
  en: {
    failed: 'Recharge failed. Please try again.',
    closed: 'Real recharge is not available.',
    dailyLimit: "You've reached today's recharge limit. Try again tomorrow.",
    quoteChanged: 'Prices were updated. Choose a package again.',
    held: 'Payment is being reviewed for risk control. Please check back later.',
  },
  ar: {
    failed: 'فشل الشحن. حاول مرة أخرى.',
    closed: 'الشحن الحقيقي غير متاح حالياً.',
    dailyLimit: 'بلغت حد الشحن اليومي. حاول غداً.',
    quoteChanged: 'تم تحديث الأسعار. اختر الباقة من جديد.',
    held: 'عملية الدفع قيد المراجعة الأمنية. تحقق لاحقاً.',
  },
  tr: {
    failed: 'Yükleme başarısız oldu. Lütfen tekrar deneyin.',
    closed: 'Gerçek para ile yükleme kullanılamıyor.',
    dailyLimit: 'Bugünkü yükleme limitine ulaştınız. Yarın tekrar deneyin.',
    quoteChanged: 'Fiyatlar güncellendi. Paketi yeniden seçin.',
    held: 'Ödemeniz risk kontrolü için inceleniyor. Lütfen daha sonra kontrol edin.',
  },
} satisfies Record<Locale, Record<string, string>>;

/** Thrown by the client itself when the money policy says recharge is closed. */
export const RECHARGE_CLOSED = 'REAL_RECHARGE_UNAVAILABLE';

export function rechargeFailureText(locale: Locale, error: unknown) {
  const copy = rechargeCopy[locale];
  const code = error instanceof Error ? error.message : '';
  if (code === RECHARGE_CLOSED) return copy.closed;
  const restricted = restrictionMessage(locale, error);
  if (restricted) return restricted;
  if (code === 'RECHARGE_DAILY_LIMIT_EXCEEDED') return copy.dailyLimit;
  if (code === 'RECHARGE_QUOTE_EXPIRED') return copy.quoteChanged;
  return copy.failed;
}
