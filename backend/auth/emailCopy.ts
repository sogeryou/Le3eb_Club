import type { EmailCodePurpose } from './contracts.js';

/** Mail copy is independent of browser state. Unknown or absent locales use English. */
export function verificationEmail(input: { code: string; expiresInSec: number; locale?: string; purpose?: EmailCodePurpose }) {
  const minutes = Math.ceil(input.expiresInSec / 60);
  if (input.purpose === 'reset_password') {
    if (input.locale === 'tr' || input.locale === 'tr-TR') return {
      subject: 'Le3eb şifre sıfırlama kodunuz',
      text: `Şifre sıfırlama kodunuz: ${input.code}\nBu kodun geçerlilik süresi ${minutes} dakika.\nBu kodu kimseyle paylaşmayın. Şifre sıfırlama talebinde bulunmadıysanız bu e-postayı yok sayın.`,
    };
    if (input.locale === 'ar') return {
      subject: 'رمز إعادة تعيين كلمة المرور من Le3eb',
      text: `رمز إعادة تعيين كلمة المرور: ${input.code}\nتنتهي صلاحيته بعد ${minutes} دقائق.\nلا تشارك هذا الرمز مع أي شخص. إذا لم تطلب إعادة تعيين كلمة المرور، تجاهل هذه الرسالة.`,
    };
    return {
      subject: 'Le3eb password reset code',
      text: `Your password reset code: ${input.code}\nExpires in ${minutes} minutes.\nDo not share this code. If you did not request a password reset, ignore this email.`,
    };
  }
  if (input.locale === 'tr' || input.locale === 'tr-TR') return {
    subject: 'Le3eb doğrulama kodunuz',
    text: `Doğrulama kodunuz: ${input.code}\nBu kodun geçerlilik süresi ${minutes} dakika.\nBu kodu kimseyle paylaşmayın. Bu isteği siz yapmadıysanız bu e-postayı yok sayın.`,
  };
  if (input.locale === 'ar') return {
    subject: 'رمز التحقق من Le3eb',
    text: `رمز التحقق: ${input.code}\nتنتهي صلاحيته بعد ${minutes} دقائق.\nلا تشارك هذا الرمز مع أي شخص.`,
  };
  return { subject: 'Le3eb verification code', text: `Your verification code: ${input.code}\nExpires in ${minutes} minutes.\nDo not share this code. If you did not request it, ignore this email.` };
}
