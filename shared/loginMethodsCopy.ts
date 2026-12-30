type Locale = 'en' | 'ar' | 'tr';
export type LoginMethodPurpose = 'link_google' | 'link_email' | 'unlink_google';

export interface LoginMethodsCopy {
  title: string;
  intro: string;
  loading: string;
  loadFailed: string;
  retry: string;
  emailLogin: string;
  on: string;
  off: string;
  turnOn: string;
  google: string;
  linked: string;
  notLinked: string;
  link: string;
  unlink: string;
  lastMethod: string;
  emailOffHint: string;
  stepTitle: Record<LoginMethodPurpose, string>;
  chooseGoogle: (email: string) => string;
  googleUnavailable: string;
  codeSent: (email: string) => string;
  codeLabel: string;
  resend: string;
  resendIn: (seconds: number) => string;
  confirm: string;
  working: string;
  cancel: string;
  unlinkTitle: string;
  unlinkBody: string;
  googleLinked: string;
  emailTurnedOn: string;
  codeInvalid: string;
  codeInvalidGoogle: string;
  proofExpired: string;
  otherAccount: (email: string) => string;
  differentEmail: (email: string) => string;
  changed: string;
  unavailable: string;
  cooldown: string;
  failed: string;
}

/** Keeps an email address in one left-to-right run inside Arabic text, so punctuation stays put. */
const ltr = (text: string) => `\u2068${text}\u2069`;

const copies: Record<Locale, LoginMethodsCopy> = {
  en: {
    title: 'Login methods',
    intro: 'Choose how you log in. Your account, email and wallet stay the same.',
    loading: 'Loading…',
    loadFailed: 'Could not load your login methods.',
    retry: 'Retry',
    emailLogin: 'Email login',
    on: 'On',
    off: 'Off',
    turnOn: 'Turn on',
    google: 'Google',
    linked: 'Linked',
    notLinked: 'Not linked',
    link: 'Link',
    unlink: 'Unlink',
    lastMethod: 'Google is your only way to log in. Turn on email login before you unlink it.',
    emailOffHint: 'Verify your email once to also log in with an email code.',
    stepTitle: { link_google: 'Link Google', link_email: 'Turn on email login', unlink_google: 'Unlink Google' },
    chooseGoogle: email => `Choose the Google account that uses ${email}.`,
    googleUnavailable: 'Google sign-in is unavailable right now. Please try again later.',
    codeSent: email => `We sent a 6-digit code to ${email}.`,
    codeLabel: 'Verification code',
    resend: 'Resend code',
    resendIn: seconds => `Resend in ${seconds}s`,
    confirm: 'Confirm',
    working: 'Please wait…',
    cancel: 'Cancel',
    unlinkTitle: 'Unlink Google?',
    unlinkBody: 'Every device, including this one, will be signed out. Then log in again with your email.',
    googleLinked: 'Google linked.',
    emailTurnedOn: 'Email login turned on.',
    codeInvalid: 'That code is wrong or has expired.',
    codeInvalidGoogle: 'That code is wrong or has expired. Choose your Google account again, then enter the code.',
    proofExpired: 'Your Google sign-in expired. Choose your Google account again.',
    otherAccount: email => `This Google account belongs to another account. Choose the Google account that uses ${email}.`,
    differentEmail: email => `This Google account uses a different email. Choose the one that uses ${email}.`,
    changed: 'Your login methods changed. This is the latest.',
    unavailable: 'Login methods cannot be changed for this account.',
    cooldown: 'Please wait before requesting another code.',
    failed: 'Something went wrong. Please try again.',
  },
  ar: {
    title: 'طرق تسجيل الدخول',
    intro: 'اختر طريقة تسجيل الدخول. يبقى حسابك وبريدك ومحفظتك كما هي.',
    loading: 'جارٍ التحميل…',
    loadFailed: 'تعذّر تحميل طرق تسجيل الدخول.',
    retry: 'إعادة المحاولة',
    emailLogin: 'الدخول بالبريد الإلكتروني',
    on: 'مفعّل',
    off: 'غير مفعّل',
    turnOn: 'تفعيل',
    google: 'Google',
    linked: 'مرتبط',
    notLinked: 'غير مرتبط',
    link: 'ربط',
    unlink: 'إلغاء الربط',
    lastMethod: 'Google هو طريقتك الوحيدة لتسجيل الدخول. فعّل الدخول بالبريد الإلكتروني قبل إلغاء ربطه.',
    emailOffHint: 'تحقّق من بريدك مرة واحدة لتتمكن أيضًا من الدخول برمز يصلك على البريد.',
    stepTitle: { link_google: 'ربط Google', link_email: 'تفعيل الدخول بالبريد الإلكتروني', unlink_google: 'إلغاء ربط Google' },
    chooseGoogle: email => `اختر حساب Google الذي يستخدم ${ltr(email)}.`,
    googleUnavailable: 'تسجيل الدخول عبر Google غير متاح حاليًا. حاول لاحقًا.',
    codeSent: email => `أرسلنا رمزًا من ٦ أرقام إلى ${ltr(email)}.`,
    codeLabel: 'رمز التحقق',
    resend: 'إعادة إرسال الرمز',
    resendIn: seconds => `إعادة الإرسال بعد ${seconds} ث`,
    confirm: 'تأكيد',
    working: 'يرجى الانتظار…',
    cancel: 'إلغاء',
    unlinkTitle: 'إلغاء ربط Google؟',
    unlinkBody: 'سيتم تسجيل الخروج من كل الأجهزة، ومنها هذا الجهاز. ثم سجّل الدخول من جديد ببريدك الإلكتروني.',
    googleLinked: 'تم ربط Google.',
    emailTurnedOn: 'تم تفعيل الدخول بالبريد الإلكتروني.',
    codeInvalid: 'الرمز غير صحيح أو منتهي الصلاحية.',
    codeInvalidGoogle: 'الرمز غير صحيح أو منتهي الصلاحية. اختر حساب Google مرة أخرى ثم أدخل الرمز.',
    proofExpired: 'انتهت صلاحية تسجيل الدخول عبر Google. اختر حساب Google مرة أخرى.',
    otherAccount: email => `حساب Google هذا مرتبط بحساب آخر. اختر حساب Google الذي يستخدم ${ltr(email)}.`,
    differentEmail: email => `حساب Google هذا يستخدم بريدًا مختلفًا. اختر الحساب الذي يستخدم ${ltr(email)}.`,
    changed: 'تغيّرت طرق تسجيل الدخول. هذه أحدث حالة.',
    unavailable: 'لا يمكن تغيير طرق تسجيل الدخول لهذا الحساب.',
    cooldown: 'يرجى الانتظار قبل طلب رمز جديد.',
    failed: 'حدث خطأ. حاول مجددًا.',
  },
  tr: {
    title: 'Giriş yöntemleri',
    intro: 'Nasıl giriş yapacağını seç. Hesabın, e-postan ve cüzdanın aynı kalır.',
    loading: 'Yükleniyor…',
    loadFailed: 'Giriş yöntemlerin yüklenemedi.',
    retry: 'Tekrar dene',
    emailLogin: 'E-posta ile giriş',
    on: 'Açık',
    off: 'Kapalı',
    turnOn: 'Aç',
    google: 'Google',
    linked: 'Bağlı',
    notLinked: 'Bağlı değil',
    link: 'Bağla',
    unlink: 'Bağlantıyı kaldır',
    lastMethod: 'Google tek giriş yöntemin. Bağlantıyı kaldırmadan önce e-posta ile girişi aç.',
    emailOffHint: 'E-posta koduyla da giriş yapabilmek için e-postanı bir kez doğrula.',
    stepTitle: { link_google: 'Google bağla', link_email: 'E-posta ile girişi aç', unlink_google: 'Google bağlantısını kaldır' },
    chooseGoogle: email => `${email} adresini kullanan Google hesabını seç.`,
    googleUnavailable: 'Google ile giriş şu anda kullanılamıyor. Lütfen daha sonra tekrar dene.',
    codeSent: email => `${email} adresine 6 haneli bir kod gönderdik.`,
    codeLabel: 'Doğrulama kodu',
    resend: 'Kodu tekrar gönder',
    resendIn: seconds => `${seconds} sn sonra tekrar gönder`,
    confirm: 'Onayla',
    working: 'Lütfen bekle…',
    cancel: 'İptal',
    unlinkTitle: 'Google bağlantısı kaldırılsın mı?',
    unlinkBody: 'Bu cihaz dahil tüm cihazlarda oturumun kapanacak. Ardından e-postanla tekrar giriş yap.',
    googleLinked: 'Google bağlandı.',
    emailTurnedOn: 'E-posta ile giriş açıldı.',
    codeInvalid: 'Kod yanlış ya da süresi dolmuş.',
    codeInvalidGoogle: 'Kod yanlış ya da süresi dolmuş. Google hesabını yeniden seç, sonra kodu gir.',
    proofExpired: 'Google girişinin süresi doldu. Google hesabını yeniden seç.',
    otherAccount: email => `Bu Google hesabı başka bir hesaba bağlı. ${email} adresini kullanan Google hesabını seç.`,
    differentEmail: email => `Bu Google hesabı farklı bir e-posta kullanıyor. ${email} adresini kullananı seç.`,
    changed: 'Giriş yöntemlerin değişti. En güncel hâli bu.',
    unavailable: 'Bu hesabın giriş yöntemleri değiştirilemez.',
    cooldown: 'Yeni kod istemeden önce lütfen biraz bekle.',
    failed: 'Bir şeyler ters gitti. Lütfen tekrar dene.',
  },
};

export function loginMethodsCopy(locale: Locale): LoginMethodsCopy {
  return copies[locale] ?? copies.en;
}
