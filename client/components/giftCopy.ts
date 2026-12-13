import type { GiftMessage } from '@shared/gifts';
import type { Locale } from '../i18n/locale';

export const giftCopy = {
  en: { gifted: 'Gifted', purchased: 'Purchased',
    title: 'Send a gift', back: 'Back', send: 'Send', quantity: 'Quantity', coins: 'Coins', sent: 'Gift sent',
    income: 'Gift income', earn: 'Receive diamonds when someone sends you a gift.', retry: 'Try again',
    unavailable: 'Gifting is unavailable.', changed: 'Gifts changed. Reopen the list.', debt: 'Repay your balance before sending gifts.',
    total: 'Total', low: 'Not enough coins', recharge: 'Top up', failed: 'Could not confirm. Retry the same gift.' },
  ar: { gifted: 'هدية', purchased: 'مشتراة',
    title: 'إرسال هدية', back: 'رجوع', send: 'إرسال', quantity: 'الكمية', coins: 'العملات', sent: 'تم إرسال الهدية',
    income: 'دخل الهدايا', earn: 'تحصل على ألماس عندما يرسل لك أحدهم هدية.', retry: 'إعادة المحاولة',
    unavailable: 'الإهداء غير متاح.', changed: 'تغيّرت الهدايا. افتح القائمة مجددًا.', debt: 'سدّد المبلغ المستحق قبل إرسال الهدايا.',
    total: 'الإجمالي', low: 'العملات غير كافية', recharge: 'اشحن رصيدك', failed: 'تعذّر التأكيد. أعد محاولة إرسال الهدية نفسها.' },
  tr: { gifted: 'Hediye', purchased: 'Satın alınan',
    title: 'Hediye gönder', back: 'Geri', send: 'Gönder', quantity: 'Adet', coins: 'Jeton', sent: 'Hediye gönderildi',
    income: 'Hediye geliri', earn: 'Hediye aldığında elmas kazanırsın.', retry: 'Tekrar dene',
    unavailable: 'Hediye gönderilemiyor.', changed: 'Hediyeler değişti. Listeyi yeniden aç.', debt: 'Hediye göndermeden önce borcunu öde.',
    total: 'Toplam', low: 'Yetersiz jeton', recharge: 'Jeton yükle', failed: 'Onay alınamadı. Aynı hediyeyi tekrar dene.' },
};

export function giftText(gift: GiftMessage, locale: Locale) {
  return `${gift.icon} ${gift.name[locale]} × ${gift.quantity}`;
}

export function giftShortfall(locale: Locale, total: number, available?: number) {
  if (available === undefined || !Number.isSafeInteger(available) || available < 0 || total <= available) return null;
  const amount = total - available;
  if (locale === 'tr') return { prefix: '', amount, suffix: ' jeton daha gerekiyor' };
  if (locale === 'ar') {
    const form = new Intl.PluralRules('ar').select(amount);
    const unit = form === 'few' ? 'عملات' : form === 'two' ? 'من العملات' : 'عملة';
    return { prefix: 'ينقصك ', amount, suffix: ' ' + unit };
  }
  return { prefix: 'You need ', amount, suffix: amount === 1 ? ' more coin' : ' more coins' };
}
