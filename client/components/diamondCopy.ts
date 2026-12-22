import type { Locale } from '../i18n/locale';

/**
 * Wallet copy for withdrawing diamonds and exchanging them to coins.
 * API error codes are never shown as they arrive; each one maps to a plain sentence here.
 * There is one coin balance, so nothing here names purchased or gifted coins.
 */
const en = {
  withdraw: 'Withdraw',
  exchange: 'Exchange',
  withdrawTitle: 'Withdraw diamonds',
  exchangeTitle: 'Exchange to coins',
  close: 'Close',
  amount: 'Diamonds',
  available: 'Available: {n}',
  frozen: '{n} held for withdrawal',
  all: 'All',
  rate: '{d} diamonds = {usd}',
  exchangeRate: '{d} diamonds = {c} coins',
  youReceive: 'You receive',
  fee: 'Fee',
  rules: 'Minimum {min}, in steps of {step}, up to {max} per request. Up to {limit} requests in any 7 days.',
  manual: 'Payouts are reviewed and paid manually. Diamonds are held until the request is paid, rejected or cancelled.',
  submitWithdraw: 'Request withdrawal',
  submitExchange: 'Exchange',
  sending: 'Sending…',
  coinsYouGet: 'Coins you get',
  debtFirst: '{n} of these coins will repay your refund debt first.',
  debtBlocksWithdraw: 'You have a refund debt of {n} coins. Repay it before you withdraw.',
  withdrawDone: 'Withdrawal requested: {d} diamonds for {usd}.',
  exchangeDone: 'Exchanged {d} diamonds for {c} coins.',
  exchangeDoneDebt: 'Exchanged {d} diamonds for {c} coins. {r} coins repaid your refund debt.',
  policyRefreshed: 'The rates were updated. Check the new amount and try again.',
  errors: {
    WITHDRAW_AMOUNT_INVALID: 'Enter a whole number of diamonds.',
    WITHDRAW_BELOW_MIN: 'The minimum withdrawal is {min} diamonds.',
    WITHDRAW_STEP_INVALID: 'Enter an amount in steps of {step} diamonds.',
    WITHDRAW_ABOVE_MAX: 'The most you can withdraw at once is {max} diamonds.',
    WITHDRAWAL_WEEKLY_LIMIT: 'You have reached {limit} withdrawal requests in 7 days. Try again later.',
    WALLET_DEBT_BLOCKED: 'You have a refund debt. Repay it before you withdraw.',
    DIAMOND_POLICY_CONFLICT: 'The rates were updated. Check the new amount and try again.',
    WALLET_INSUFFICIENT_DIAMONDS: 'You do not have enough diamonds.',
    EXCHANGE_AMOUNT_INVALID: 'This amount is too small to exchange.',
    DIAMOND_ACTION_BLOCKED: 'This is not available for your account.',
    IDEMPOTENCY_CONFLICT: 'This request was already sent with a different amount. Close and try again.',
    FAILED: 'Something went wrong. Please try again.',
  },
};

const ar: typeof en = {
  withdraw: 'سحب',
  exchange: 'تحويل',
  withdrawTitle: 'سحب الماس',
  exchangeTitle: 'تحويل إلى عملات',
  close: 'إغلاق',
  amount: 'الماس',
  available: 'المتاح: {n}',
  frozen: '{n} محجوزة للسحب',
  all: 'الكل',
  rate: '{d} ماسة = {usd}',
  exchangeRate: '{d} ماسة = {c} عملة',
  youReceive: 'ستحصل على',
  fee: 'الرسوم',
  rules: 'الحد الأدنى {min}، بمضاعفات {step}، وحتى {max} في الطلب الواحد. حتى {limit} طلبات خلال أي 7 أيام.',
  manual: 'تُراجَع طلبات السحب وتُدفع يدوياً. يبقى الماس محجوزاً حتى يُدفع الطلب أو يُرفض أو يُلغى.',
  submitWithdraw: 'طلب السحب',
  submitExchange: 'تحويل',
  sending: 'جارٍ الإرسال…',
  coinsYouGet: 'العملات التي ستحصل عليها',
  debtFirst: 'سيُستخدم {n} من هذه العملات لسداد دين الاسترداد أولاً.',
  debtBlocksWithdraw: 'عليك دين استرداد بقيمة {n} عملة. سدّده قبل السحب.',
  withdrawDone: 'تم طلب السحب: {d} ماسة مقابل {usd}.',
  exchangeDone: 'تم تحويل {d} ماسة إلى {c} عملة.',
  exchangeDoneDebt: 'تم تحويل {d} ماسة إلى {c} عملة. سُدّد {r} عملة من دين الاسترداد.',
  policyRefreshed: 'تم تحديث الأسعار. راجع المبلغ الجديد وحاول مرة أخرى.',
  errors: {
    WITHDRAW_AMOUNT_INVALID: 'أدخل عدداً صحيحاً من الماس.',
    WITHDRAW_BELOW_MIN: 'الحد الأدنى للسحب هو {min} ماسة.',
    WITHDRAW_STEP_INVALID: 'أدخل مبلغاً بمضاعفات {step} ماسات.',
    WITHDRAW_ABOVE_MAX: 'أقصى ما يمكن سحبه في المرة الواحدة هو {max} ماسة.',
    WITHDRAWAL_WEEKLY_LIMIT: 'بلغت {limit} طلبات سحب خلال 7 أيام. حاول لاحقاً.',
    WALLET_DEBT_BLOCKED: 'عليك دين استرداد. سدّده قبل السحب.',
    DIAMOND_POLICY_CONFLICT: 'تم تحديث الأسعار. راجع المبلغ الجديد وحاول مرة أخرى.',
    WALLET_INSUFFICIENT_DIAMONDS: 'ليس لديك ما يكفي من الماس.',
    EXCHANGE_AMOUNT_INVALID: 'هذا المبلغ أصغر من أن يُحوَّل.',
    DIAMOND_ACTION_BLOCKED: 'هذه الخدمة غير متاحة لحسابك.',
    IDEMPOTENCY_CONFLICT: 'أُرسل هذا الطلب من قبل بمبلغ مختلف. أغلق النافذة وحاول من جديد.',
    FAILED: 'حدث خطأ. حاول مرة أخرى.',
  },
};

const tr: typeof en = {
  withdraw: 'Çek',
  exchange: 'Dönüştür',
  withdrawTitle: 'Elmas çek',
  exchangeTitle: 'Jetona dönüştür',
  close: 'Kapat',
  amount: 'Elmas',
  available: 'Kullanılabilir: {n}',
  frozen: '{n} çekim için bekletiliyor',
  all: 'Tümü',
  rate: '{d} elmas = {usd}',
  exchangeRate: '{d} elmas = {c} jeton',
  youReceive: 'Alacağınız tutar',
  fee: 'Ücret',
  rules: 'En az {min}, {step} elmaslık adımlarla, talep başına en fazla {max}. Herhangi bir 7 günde en fazla {limit} talep.',
  manual: 'Ödemeler incelenir ve elle yapılır. Talep ödenene, reddedilene veya iptal edilene kadar elmaslar bekletilir.',
  submitWithdraw: 'Çekim talep et',
  submitExchange: 'Dönüştür',
  sending: 'Gönderiliyor…',
  coinsYouGet: 'Alacağınız jeton',
  debtFirst: 'Bu jetonların {n} tanesi önce iade borcunuzu kapatır.',
  debtBlocksWithdraw: '{n} jeton iade borcunuz var. Çekimden önce borcu kapatın.',
  withdrawDone: 'Çekim talep edildi: {usd} karşılığında {d} elmas.',
  exchangeDone: '{d} elmas {c} jetona dönüştürüldü.',
  exchangeDoneDebt: '{d} elmas {c} jetona dönüştürüldü. {r} jeton iade borcunuzu kapattı.',
  policyRefreshed: 'Oranlar güncellendi. Yeni tutarı kontrol edip tekrar deneyin.',
  errors: {
    WITHDRAW_AMOUNT_INVALID: 'Tam sayı olarak elmas girin.',
    WITHDRAW_BELOW_MIN: 'En düşük çekim {min} elmastır.',
    WITHDRAW_STEP_INVALID: 'Tutarı {step} elmaslık adımlarla girin.',
    WITHDRAW_ABOVE_MAX: 'Bir seferde en fazla {max} elmas çekebilirsiniz.',
    WITHDRAWAL_WEEKLY_LIMIT: '7 günde {limit} çekim talebine ulaştınız. Daha sonra tekrar deneyin.',
    WALLET_DEBT_BLOCKED: 'İade borcunuz var. Çekimden önce borcu kapatın.',
    DIAMOND_POLICY_CONFLICT: 'Oranlar güncellendi. Yeni tutarı kontrol edip tekrar deneyin.',
    WALLET_INSUFFICIENT_DIAMONDS: 'Yeterli elmasınız yok.',
    EXCHANGE_AMOUNT_INVALID: 'Bu tutar dönüştürmek için çok küçük.',
    DIAMOND_ACTION_BLOCKED: 'Bu işlem hesabınız için kullanılamıyor.',
    IDEMPOTENCY_CONFLICT: 'Bu talep daha önce farklı bir tutarla gönderildi. Kapatıp tekrar deneyin.',
    FAILED: 'Bir sorun oluştu. Lütfen tekrar deneyin.',
  },
};

export const diamondCopy = { en, ar, tr } satisfies Record<Locale, typeof en>;
export type DiamondErrorCode = keyof typeof en.errors;

/** Fills `{name}` slots. Values are already formatted for the reader's language. */
export function fill(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => String(vars[key] ?? match));
}

/** The sentence for an API error code (or a thrown error); unknown codes get the general failure line. */
export function diamondErrorText(locale: Locale, error: unknown, vars: Record<string, string | number> = {}): string {
  const code = typeof error === 'string' ? error : error instanceof Error ? error.message : '';
  const errors = diamondCopy[locale].errors;
  return fill(errors[code as DiamondErrorCode] ?? errors.FAILED, vars);
}
