import { ApiResponseError } from '@shared/apiClient';
import { CONTENT_WORDLIST_BLOCKED_CODE } from '@shared/moderation';
import type { Locale } from './locale';

/** Which text the reader has to change. `field` is any other single input; `any` is when the server named none. */
export type WordlistItem = 'post' | 'comment' | 'review' | 'username' | 'bio' | 'field' | 'any';

const COPY: Record<WordlistItem, Record<Locale, string>> = {
  post: {
    en: 'Your post text contains words that aren’t allowed. Edit the text and publish again.',
    ar: 'يحتوي نص منشورك على كلمات غير مسموح بها. عدّل النص ثم انشره مجددًا.',
    tr: 'Gönderi metninizde izin verilmeyen kelimeler var. Metni düzenleyip yeniden paylaşın.',
  },
  comment: {
    en: 'Your comment contains words that aren’t allowed. Edit it and send again.',
    ar: 'يحتوي تعليقك على كلمات غير مسموح بها. عدّله ثم أرسله مجددًا.',
    tr: 'Yorumunuzda izin verilmeyen kelimeler var. Düzenleyip yeniden gönderin.',
  },
  review: {
    en: 'Your review contains words that aren’t allowed. Edit it and submit again.',
    ar: 'يحتوي تقييمك على كلمات غير مسموح بها. عدّله ثم أرسله مجددًا.',
    tr: 'Değerlendirmenizde izin verilmeyen kelimeler var. Düzenleyip yeniden gönderin.',
  },
  username: {
    en: 'This nickname contains words that aren’t allowed. Choose a different one.',
    ar: 'يحتوي هذا الاسم المستعار على كلمات غير مسموح بها. اختر اسمًا آخر.',
    tr: 'Bu takma adda izin verilmeyen kelimeler var. Başka bir ad seçin.',
  },
  bio: {
    en: 'Your bio contains words that aren’t allowed. Edit it and save again.',
    ar: 'تحتوي نبذتك على كلمات غير مسموح بها. عدّلها ثم احفظ مجددًا.',
    tr: 'Biyografinizde izin verilmeyen kelimeler var. Düzenleyip yeniden kaydedin.',
  },
  field: {
    en: 'This field contains words that aren’t allowed. Edit it and try again.',
    ar: 'يحتوي هذا الحقل على كلمات غير مسموح بها. عدّله ثم حاول مجددًا.',
    tr: 'Bu alanda izin verilmeyen kelimeler var. Düzenleyip yeniden deneyin.',
  },
  any: {
    en: 'Your text contains words that aren’t allowed. Edit it and try again.',
    ar: 'يحتوي النص على كلمات غير مسموح بها. عدّله ثم حاول مجددًا.',
    tr: 'Metninizde izin verilmeyen kelimeler var. Düzenleyip yeniden deneyin.',
  },
};

export const wordlistMessage = (locale: Locale, item: WordlistItem) => COPY[item][locale];

/**
 * Whether the server refused the text for its wording, and which field it named (`details.field`).
 * Null for any other failure. The server never says which word, so neither does the page.
 */
export function wordlistBlock(error: unknown): { field?: string } | null {
  if (!(error instanceof Error)) return null;
  const coded = error as Error & { code?: unknown; field?: unknown };
  if (coded.code !== CONTENT_WORDLIST_BLOCKED_CODE && error.message !== CONTENT_WORDLIST_BLOCKED_CODE) return null;
  const field = error instanceof ApiResponseError ? error.details?.field : coded.field;
  return typeof field === 'string' ? { field } : {};
}
