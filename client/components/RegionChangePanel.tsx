import { apiUrl, readJsonResponse } from '@shared/apiClient';
import { useI18n } from '../i18n/I18nProvider';
export const regionCopy = {
  en: { title: 'Community region', current: 'Current region', target: 'Target region', reason: 'Reason',
    debtLine: (debt: string) => `You owe ${debt} coins. New top-ups repay it automatically; spending is paused until then.`,
    names: { ar: 'Arabic region', tr: 'Turkish region', en: 'International region' },
    defaultFallback: 'Default region assigned · awaiting review',
    admin: 'Region review', approve: 'Approve', reject: 'Reject', unplaced: 'Awaiting placement', place: 'Confirm placement', dismiss: 'Keep current region', all: 'All regions', none: 'No pending reviews',
    pages: 'Review pages', previous: 'Previous', next: 'Next',
    debt: 'Refund debt',
    transfer: 'Region transfer',
    clearDiamonds: 'Diamonds cleared',
    search: 'Search by name or ID',
    user: 'User',
    preview: 'Preview transfer',
    confirm: 'Confirm transfer and clear diamonds',
    coins: 'Coins',
    rate: 'Rate',
    done: 'Transfer completed',
    failed: 'Unable to transfer. Check open orders, holds, debts, pending payments and permissions, then preview again.',
    refresh: 'Refresh',
    reviewNote: 'Review reason',
  },
  ar: { title: 'منطقة المجتمع', current: 'المنطقة الحالية', target: 'المنطقة المطلوبة', reason: 'السبب',
    debtLine: (debt: string) => `عليك ${debt} عملة مستحقة. يُسدَّد تلقائيًا من الشحن الجديد، والإنفاق متوقف حتى السداد.`,
    names: { ar: 'المنطقة العربية', tr: 'المنطقة التركية', en: 'المنطقة الدولية' },
    defaultFallback: 'تم تعيين المنطقة الافتراضية · بانتظار المراجعة',
    admin: 'مراجعة المنطقة', approve: 'موافقة', reject: 'رفض', unplaced: 'بانتظار تحديد المنطقة', place: 'تأكيد المنطقة', dismiss: 'الاحتفاظ بالمنطقة الحالية', all: 'كل المناطق', none: 'لا توجد مراجعات معلّقة',
    pages: 'صفحات المراجعة', previous: 'السابق', next: 'التالي',
    debt: 'دين الاسترداد',
    transfer: 'نقل المنطقة',
    clearDiamonds: 'تصفير الماس',
    search: 'بحث بالاسم أو المعرّف',
    user: 'المستخدم',
    preview: 'معاينة النقل',
    confirm: 'تأكيد النقل وتصفير الماس',
    coins: 'العملات',
    rate: 'سعر التحويل',
    done: 'تم النقل',
    failed: 'تعذّر النقل. تحقّق من الطلبات والمبالغ المجمدة والديون والمدفوعات المعلّقة والصلاحيات ثم أعد المعاينة.',
    refresh: 'تحديث',
    reviewNote: 'سبب القرار',
  },
  tr: { title: 'Topluluk bölgesi', current: 'Mevcut bölge', target: 'Hedef bölge', reason: 'Gerekçe',
    debtLine: (debt: string) => `${debt} jeton borcunuz var. Yeni yüklemeler borcu otomatik kapatır; o zamana kadar harcama durur.`,
    names: { ar: 'Arapça bölgesi', tr: 'Türkçe bölgesi', en: 'Uluslararası bölge' },
    defaultFallback: 'Varsayılan bölge atandı · inceleme bekleniyor',
    admin: 'Bölge incelemesi', approve: 'Onayla', reject: 'Reddet', unplaced: 'Bölge ataması bekleniyor', place: 'Bölgeyi doğrula', dismiss: 'Mevcut bölgeyi koru', all: 'Tüm bölgeler', none: 'Bekleyen inceleme yok',
    pages: 'İnceleme sayfaları', previous: 'Önceki', next: 'Sonraki',
    debt: 'İade borcu',
    transfer: 'Bölge değişikliği',
    clearDiamonds: 'Sıfırlanacak elmas',
    search: 'Ad veya kimlikle ara',
    user: 'Kullanıcı',
    preview: 'Aktarımı önizle',
    confirm: 'Aktarımı onayla ve elmasları sıfırla',
    coins: 'Jeton',
    rate: 'Kur',
    done: 'Aktarım tamamlandı',
    failed: 'Aktarım yapılamadı. Siparişleri, blokeleri, borçları, bekleyen ödemeleri ve izinleri kontrol edip tekrar önizleyin.',
    refresh: 'Yenile',
    reviewNote: 'Karar gerekçesi',
  },
} as const;
export function useRegionCopy() { const { locale } = useI18n(); return regionCopy[locale === 'ar' || locale === 'tr' ? locale : 'en']; }
export function walletDisplayState(wallet?: { balance?: number; recoverableDebt?: number } | null) {
  const debt = wallet?.recoverableDebt ?? Math.max(0, -(wallet?.balance ?? 0));
  return { available: debt ? 0 : wallet?.balance ?? 0, debt, blocked: debt > 0 };
}
export function formatDebtNotice(locale: string, debt?: number) {
  const c = regionCopy[locale === 'ar' || locale === 'tr' ? locale : 'en'];
  return debt ? c.debtLine(String(debt)) : c.debt;
}
export async function regionCall<T>(token: string, path: string, body?: object): Promise<T> {
  return readJsonResponse<T>(await fetch(apiUrl(path), { method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }));
}
export const regionFieldClass = 'block w-full rounded-xl border border-surface-3 bg-surface-1 p-3 text-ink';
export const regionButtonClass = 'min-h-11 rounded-xl bg-brand px-4 py-2 font-bold text-white disabled:opacity-40';
