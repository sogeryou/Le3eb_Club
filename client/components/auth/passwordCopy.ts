import type { Locale } from '../../i18n/locale';

export const passwordCopy = {
  en: {
    setTitle: 'Set Password',
    changeTitle: 'Change Password',
    setIntro: 'Add a login password for your account. Setting a password signs out all other devices immediately.',
    changeIntro: 'Update your login password. Changing your password signs out all other devices immediately.',
    currentLabel: 'Current Password',
    currentPlaceholder: 'Enter your current password',
    newLabel: 'New Password',
    newPlaceholder: 'Min. 8 characters',
    confirmLabel: 'Confirm New Password',
    confirmPlaceholder: 'Repeat new password',
    ruleHint: 'Use 8–128 characters with at least one letter and one number.',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    setAction: 'Set Password',
    changeAction: 'Update Password',
    saving: 'Saving…',
    setSuccess: 'Password set. Other devices have been signed out.',
    changeSuccess: 'Password updated. Other devices have been signed out.',
    errCurrentRequired: 'Enter your current password.',
    errCurrentInvalid: 'Your current password is incorrect.',
    errWeak: 'Use 8–128 characters with at least one letter and one number.',
    errMismatch: 'Passwords do not match.',
    errUnchanged: 'Your new password must be different from your current password.',
    errAlreadySet: 'A password is already set on this account. Refresh and use Change Password.',
    errNotSet: 'No password is set on this account yet.',
    errRateLimited: 'Too many failed attempts. Please try again later.',
    errRateLimitedMinutes: 'Too many failed attempts. Try again in {count} min.',
    errRateLimitedSeconds: 'Too many failed attempts. Try again in {count} sec.',
    errUnavailable: 'This account cannot update its password right now.',
    errUnauthorized: 'Your session expired. Please log in again.',
    errFailed: 'Could not update your password. Try again.',
  },
  ar: {
    setTitle: 'تعيين كلمة المرور',
    changeTitle: 'تغيير كلمة المرور',
    setIntro: 'أضف كلمة مرور لحسابك لتتمكّن من تسجيل الدخول بها. يؤدي تعيين كلمة المرور إلى تسجيل الخروج من جميع الأجهزة الأخرى فورًا.',
    changeIntro: 'حدّث كلمة مرور تسجيل الدخول. يؤدي تغيير كلمة المرور إلى تسجيل الخروج من جميع الأجهزة الأخرى فورًا.',
    currentLabel: 'كلمة المرور الحالية',
    currentPlaceholder: 'أدخل كلمة المرور الحالية',
    newLabel: 'كلمة المرور الجديدة',
    newPlaceholder: '٨ أحرف على الأقل',
    confirmLabel: 'تأكيد كلمة المرور الجديدة',
    confirmPlaceholder: 'أعد إدخال كلمة المرور الجديدة',
    ruleHint: 'استخدم 8 إلى 128 حرفًا، وتتضمن حرفًا واحدًا ورقمًا واحدًا على الأقل.',
    showPassword: 'إظهار كلمة المرور',
    hidePassword: 'إخفاء كلمة المرور',
    setAction: 'تعيين كلمة المرور',
    changeAction: 'تحديث كلمة المرور',
    saving: 'جارٍ الحفظ…',
    setSuccess: 'تم تعيين كلمة المرور. تم تسجيل الخروج من جميع الأجهزة الأخرى.',
    changeSuccess: 'تم تحديث كلمة المرور. تم تسجيل الخروج من جميع الأجهزة الأخرى.',
    errCurrentRequired: 'أدخل كلمة المرور الحالية.',
    errCurrentInvalid: 'كلمة المرور الحالية غير صحيحة.',
    errWeak: 'استخدم 8 إلى 128 حرفًا، وتتضمن حرفًا واحدًا ورقمًا واحدًا على الأقل.',
    errMismatch: 'كلمتا المرور غير متطابقتين.',
    errUnchanged: 'يجب أن تختلف كلمة المرور الجديدة عن كلمة المرور الحالية.',
    errAlreadySet: 'تم تعيين كلمة مرور لهذا الحساب بالفعل.',
    errNotSet: 'لم يتم تعيين كلمة مرور لهذا الحساب بعد.',
    errRateLimited: 'محاولات خاطئة كثيرة جدًا. حاول مرة أخرى لاحقًا.',
    errRateLimitedMinutes: 'محاولات خاطئة كثيرة جدًا. حاول مرة أخرى بعد {count} دقيقة.',
    errRateLimitedSeconds: 'محاولات خاطئة كثيرة جدًا. حاول مرة أخرى بعد {count} ثانية.',
    errUnavailable: 'لا يمكن لهذا الحساب تحديث كلمة المرور حاليًا.',
    errUnauthorized: 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.',
    errFailed: 'تعذّر تحديث كلمة المرور. حاول مرة أخرى.',
  },
  tr: {
    setTitle: 'Şifre Belirle',
    changeTitle: 'Şifreyi Değiştir',
    setIntro: 'Hesabınıza şifre ile giriş yapabilmek için bir şifre belirleyin. Şifre belirlediğinizde diğer tüm cihazlardaki oturumlar hemen kapatılır.',
    changeIntro: 'Giriş şifrenizi güncelleyin. Şifrenizi değiştirdiğinizde diğer tüm cihazlardaki oturumlar hemen kapatılır.',
    currentLabel: 'Mevcut Şifre',
    currentPlaceholder: 'Mevcut şifrenizi girin',
    newLabel: 'Yeni Şifre',
    newPlaceholder: 'En az 8 karakter',
    confirmLabel: 'Yeni Şifreyi Onayla',
    confirmPlaceholder: 'Yeni şifreyi tekrarlayın',
    ruleHint: 'En az bir harf ve bir rakam içeren 8–128 karakter kullanın.',
    showPassword: 'Şifreyi göster',
    hidePassword: 'Şifreyi gizle',
    setAction: 'Şifre Belirle',
    changeAction: 'Şifreyi Güncelle',
    saving: 'Kaydediliyor…',
    setSuccess: 'Şifre belirlendi. Diğer tüm cihazlardaki oturumlar kapatıldı.',
    changeSuccess: 'Şifre güncellendi. Diğer tüm cihazlardaki oturumlar kapatıldı.',
    errCurrentRequired: 'Mevcut şifrenizi girin.',
    errCurrentInvalid: 'Mevcut şifreniz hatalı.',
    errWeak: 'En az bir harf ve bir rakam içeren 8–128 karakter kullanın.',
    errMismatch: 'Şifreler eşleşmiyor.',
    errUnchanged: 'Yeni şifre mevcut şifreden farklı olmalıdır.',
    errAlreadySet: 'Bu hesapta zaten bir şifre tanımlı.',
    errNotSet: 'Bu hesapta henüz bir şifre tanımlı değil.',
    errRateLimited: 'Çok fazla hatalı deneme. Lütfen daha sonra tekrar deneyin.',
    errRateLimitedMinutes: 'Çok fazla hatalı deneme. {count} dakika sonra tekrar deneyin.',
    errRateLimitedSeconds: 'Çok fazla hatalı deneme. {count} saniye sonra tekrar deneyin.',
    errUnavailable: 'Bu hesap şu anda şifresini güncelleyemiyor.',
    errUnauthorized: 'Oturumunuz sona erdi. Lütfen tekrar giriş yapın.',
    errFailed: 'Şifre güncellenemedi. Tekrar deneyin.',
  },
} as const;

export type PasswordCopy = { [K in keyof typeof passwordCopy.en]: string };

export function getPasswordCopy(locale: Locale): PasswordCopy {
  return locale === 'ar' ? passwordCopy.ar : locale === 'tr' ? passwordCopy.tr : passwordCopy.en;
}

export function formatRetryWait(copy: Pick<PasswordCopy, 'errRateLimited' | 'errRateLimitedMinutes' | 'errRateLimitedSeconds'>, retryAfterSec?: unknown): string {
  if (typeof retryAfterSec !== 'number' || !Number.isFinite(retryAfterSec) || retryAfterSec <= 0) {
    return copy.errRateLimited;
  }
  if (retryAfterSec >= 60) {
    return copy.errRateLimitedMinutes.replace('{count}', String(Math.ceil(retryAfterSec / 60)));
  }
  return copy.errRateLimitedSeconds.replace('{count}', String(Math.ceil(retryAfterSec)));
}
