import type { Locale } from '../i18n/locale';

/**
 * Copy added for the v4 application wizard and service form.
 * Everything else on those pages comes from the existing source labels.
 */
export type ApplyCopy = {
  stylePlaceholder: string;
  recordGreeting: string;
  pendingBody: string;
  pricingSubtitle: string;
  pricePlaceholder: string;
  deleteService: string;
  deleteServiceBody: string;
  requiredFields: string;
  noGames: string;
  coverIntroPlaceholder: string;
};

const copy: Record<Locale, ApplyCopy> = {
  en: {
    stylePlaceholder: 'Enter play style',
    recordGreeting: 'Record a greeting · max 30s',
    pendingBody: 'Your application is awaiting review. Check this page for the actual approval status.',
    pricingSubtitle: 'Set the hourly price for your selected game.',
    pricePlaceholder: 'Hourly price in coins',
    deleteService: 'Delete Service',
    deleteServiceBody: 'Are you sure you want to delete this service?',
    requiredFields: 'Please fill in all required fields',
    noGames: 'No games here yet',
    coverIntroPlaceholder: 'A short catchy intro for your cover...',
  },
  ar: {
    stylePlaceholder: 'أدخل أسلوب اللعب',
    recordGreeting: 'سجّل تحية · 30 ثانية كحد أقصى',
    pendingBody: 'طلبك قيد المراجعة. راجع هذه الصفحة لمعرفة حالة الموافقة الفعلية.',
    pricingSubtitle: 'حدد سعر الساعة للعبة المختارة.',
    pricePlaceholder: 'سعر الساعة بالعملات',
    deleteService: 'حذف الخدمة',
    deleteServiceBody: 'هل أنت متأكد من حذف هذه الخدمة؟',
    requiredFields: 'يرجى تعبئة جميع الحقول المطلوبة',
    noGames: 'لا توجد ألعاب هنا بعد',
    coverIntroPlaceholder: 'وصف قصير وجذاب لغلافك...',
  },
  tr: {
    stylePlaceholder: 'Oyun tarzını girin',
    recordGreeting: 'Karşılama kaydet · en fazla 30 sn',
    pendingBody: 'Başvurunuz inceleme bekliyor. Güncel onay durumunu bu sayfadan kontrol edin.',
    pricingSubtitle: 'Seçtiğiniz oyunun saatlik fiyatını belirleyin.',
    pricePlaceholder: 'Jeton cinsinden saatlik fiyat',
    deleteService: 'Hizmeti Sil',
    deleteServiceBody: 'Bu hizmeti silmek istediğinizden emin misiniz?',
    requiredFields: 'Lütfen tüm zorunlu alanları doldurun',
    noGames: 'Burada henüz oyun yok',
    // Shorter than the shared Turkish label, which did not fit a 360px screen.
    coverIntroPlaceholder: 'Kapağınız için kısa bir tanıtım...',
  },
};

export const applyCopy = (locale: Locale): ApplyCopy => copy[locale] ?? copy.en;

/**
 * Arabic for existing English source strings on these pages that had no Arabic yet.
 * English and Turkish already resolve through the shared source labels.
 */
export const applyArabic: Record<string, string> = {
  'Application Pending': 'الطلب قيد المراجعة',
  'Back to Profile': 'العودة إلى الملف الشخصي',
  'Games': 'الألعاب',
  'Chill': 'ترفيه',
  'Configure your {gameName} details.': 'أدخل تفاصيلك في {gameName}.',
  'Tell users about your skills and playstyle...': 'أخبر المستخدمين عن مهاراتك وأسلوب لعبك...',
  'Make your profile stand out with a voice recording and a great cover.': 'ميّز ملفك بتسجيل صوتي وصورة غلاف جذابة.',
  'Portrait recommended': 'يُفضّل أن تكون الصورة عمودية',
  'e.g. Pro Carry Service': 'مثال: خدمة لعب احترافية',
};

/**
 * Units a service can be priced in. The application endpoint stores one hourly rate only,
 * so `match` stays out of this list until the backend can store a unit per service.
 */
export const serviceUnits = ['hour'] as const;
