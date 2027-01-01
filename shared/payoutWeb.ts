export type WebPayoutAccount = { method: 'WISE'; email: string; name: string }
  | { method: 'USDT'; network: 'TRC20'; address: string };

export const accountLabel = (account: WebPayoutAccount) => account.method === 'WISE'
  ? `Wise · ${account.email} · ${account.name}`
  : `USDT · ${account.network} · ${account.address}`;

export const payoutWeb = {
  en: {
    method: 'Receive via', email: 'Wise email', name: 'Recipient name', address: 'TRC20 address',
    remember: 'Remember this account', forget: 'Delete saved account', confirm: 'Confirm account and submit',
    invalid: 'Check the payout details and try again.', check: 'Check your email to claim your Wise transfer.',
    unavailable: 'Payout accounts are unavailable right now.',
  },
  ar: {
    method: 'طريقة الاستلام', email: 'بريد Wise الإلكتروني', name: 'اسم المستلم', address: 'عنوان TRC20',
    remember: 'تذكّر هذا الحساب', forget: 'حذف الحساب المحفوظ', confirm: 'تأكيد الحساب وإرسال الطلب',
    invalid: 'تحقق من بيانات الاستلام وحاول مجددًا.', check: 'تحقق من بريدك الإلكتروني لاستلام حوالة Wise.',
    unavailable: 'حسابات الاستلام غير متاحة حاليًا.',
  },
  tr: {
    method: 'Ödeme yöntemi', email: 'Wise e-postası', name: 'Alıcının adı', address: 'TRC20 adresi',
    remember: 'Bu hesabı hatırla', forget: 'Kayıtlı hesabı sil', confirm: 'Hesabı onayla ve gönder',
    invalid: 'Ödeme bilgilerini kontrol edip tekrar deneyin.', check: 'Wise transferini almak için e-postanızı kontrol edin.',
    unavailable: 'Ödeme hesapları şu anda kullanılamıyor.',
  },
};
