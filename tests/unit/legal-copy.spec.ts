import { describe, expect, it } from 'vitest';
import { LEGAL_CONTACT_EMAIL, LEGAL_OPERATOR, legalCopy } from '../../client/views/legalCopy.js';
import { formatEffectiveDate } from '../../client/views/legalEffectiveDate.js';

const languages = ['en', 'ar', 'tr'] as const;
const allText = (lang: typeof languages[number]) => JSON.stringify(legalCopy[lang]);

describe('legal copy', () => {
  it('uses the decided operator and contact, with no placeholders or Chinese in the three supported legal languages', () => {
    expect(LEGAL_OPERATOR).toBe('Laeeb');
    expect(LEGAL_CONTACT_EMAIL).toBe('support@le3eb.club');
    for (const lang of languages) {
      const text = allText(lang);
      expect(text).not.toMatch(/待填|\[TBD\]|TODO/);
      expect(text).toContain(LEGAL_CONTACT_EMAIL);
      expect(text).not.toMatch(/[一-鿿]/);
    }
  });

  it('does not name technical components in user-facing text', () => {
    for (const lang of languages) expect(allText(lang)).not.toMatch(/\b(Redis|S3|Sentry|JSON|Resend|R2|Cloudflare|Railway|snapshots?|Google subject)\b/i);
  });

  it('keeps the three languages in sync section by section', () => {
    for (const kind of ['privacySections', 'termsSections'] as const) {
      const shape = (lang: typeof languages[number]) => legalCopy[lang][kind].map(s => s.body.map(b => typeof b === 'string' ? 'p' : b.length));
      for (const lang of languages) expect(shape(lang)).toEqual(shape('en'));
    }
  });
});

describe('owner-confirmed legal decisions', () => {
  const policy = {
    en: { law: /Singapore/, courts: /courts of Singapore/, month: /one month/, floor: /US\$100/, injury: /death or personal injury/, fraud: /fraud/, deletion: /30 days/, security: /1 year/, finance: /5 years/, settings: /Settings/, unavailable: /not available in this version/ },
    ar: { law: /قوانين سنغافورة/, courts: /محاكم سنغافورة/, month: /الشهر الواحد/, floor: /100 دولار أمريكي/, injury: /الوفاة أو الإصابة الشخصية/, fraud: /الاحتيال/, deletion: /30 يوماً/, security: /سنة واحدة/, finance: /5 سنوات/, settings: /الإعدادات/, unavailable: /غير متاح في هذا الإصدار/ },
    tr: { law: /Singapur hukukuna/, courts: /Singapur mahkemeleri/, month: /bir ay/, floor: /100 ABD doları/, injury: /ölüm veya bedensel yaralanma/, fraud: /dolandırıcılık/, deletion: /30 gün/, security: /1 yıl/, finance: /5 yıl/, settings: /Ayarlar/, unavailable: /bu sürümde kullanılamaz/ },
  };
  for (const lang of languages) {
    it(`${lang} preserves the Singapore law, liability carve-outs, retention and deletion launch dependency`, () => {
      const copy = legalCopy[lang]; const requirements = policy[lang];
      const privacy = JSON.stringify(copy.privacySections); const terms = JSON.stringify(copy.termsSections);
      for (const key of ['law', 'courts', 'month', 'floor', 'injury', 'fraud'] as const) expect(terms).toMatch(requirements[key]);
      for (const key of ['deletion', 'security', 'finance', 'settings', 'unavailable'] as const) expect(privacy).toMatch(requirements[key]);
      expect(terms).not.toMatch(/12 months|12 ay|الاثني عشر/);
    });
  }
});

describe('formatEffectiveDate', () => {
  it('returns null when unset or invalid so the page shows the launch-day wording', () => {
    for (const value of [undefined, '', '  ', '2027-02-30', '15/01/2027', 'launch']) expect(formatEffectiveDate(value, 'en')).toBeNull();
  });
  it('formats a configured launch day per language without timezone drift', () => {
    expect(formatEffectiveDate('2027-01-15', 'en')).toBe('January 15, 2027');
    expect(formatEffectiveDate(' 2027-01-15 ', 'tr')).toBe('15 Ocak 2027');
    expect(formatEffectiveDate('2027-01-15', 'ar')).toMatch(/يناير/);
  });
});

it('keeps the liability floor comparison and mandatory rights in every language', () => {
  for (const [lang, greater, consumer] of [
    ['en', 'greater of', 'mandatory consumer rights'],
    ['ar', 'المبلغ الأعلى', 'حقوقك الإلزامية كمستهلك'], ['tr', 'yüksek olanıyla', 'emredici tüketici haklarınız'],
  ] as const) {
    const text = JSON.stringify(legalCopy[lang].termsSections);
    expect(text).toContain(greater); expect(text).toContain(consumer);
  }
});

it('describes removal of the departing user’s posts, comments, reviews and chat bodies plus a deletion notice in both privacy and terms', () => {
  const cases = {
    en: ['posts, comments and reviews you published', 'chat messages you sent', 'deletion notice', 'not available in this version'],
    ar: ['نصوص المنشورات والتعليقات والتقييمات التي نشرتها', 'نصوص رسائل الدردشة التي أرسلتها', 'إشعاراً بالحذف', 'غير متاح في هذا الإصدار'],
    tr: ['yayımladığınız gönderilerin, yorumların ve değerlendirmelerin metinleri', 'sizin gönderdiğiniz sohbet mesajlarının metinleri', 'silinme bildirimi', 'bu sürümde kullanılamaz'],
  };
  for (const lang of languages) {
    for (const kind of ['privacySections', 'termsSections'] as const) {
      const text = JSON.stringify(legalCopy[lang][kind]);
      for (const fragment of cases[lang]) expect(text).toContain(fragment);
    }
  }
});

it('only exposes en, ar and tr legal dictionaries and the uniform Turkish terms title', () => {
  expect(Object.keys(legalCopy)).toEqual(['en', 'ar', 'tr']);
  expect(legalCopy.tr.terms).toBe('Hizmet Şartları');
});
it('states seven-day cooling, order blockers, equal access for restricted accounts and the distinct forfeiture rules', () => {
  const phrases = {
    en: ['7-day cooling-off period', 'ongoing or unsettled orders', 'Banned or risk-restricted accounts', 'purchased coins are retained', 'USDT withdrawals are not currently available'],
    ar: ['فترة تراجع مدتها 7 أيام', 'طلبات جارية أو غير مسوّاة', 'الحسابات المحظورة أو المقيّدة', 'يُحتفظ بالعملات المشتراة', 'السحب بعملة USDT غير متاح حالياً'],
    tr: ['7 günlük vazgeçme süresi', 'devam eden veya hesaplaşması tamamlanmamış siparişler', 'Yasaklı veya risk nedeniyle kısıtlı hesaplar', 'satın alınmış jetonlar korunur', 'USDT çekimleri şu anda kullanılamaz'],
  };
  for (const lang of languages) {
    const text = allText(lang);
    for (const phrase of phrases[lang]) expect(text).toContain(phrase);
    expect(text).not.toMatch(/must be operational before launch|planned and must|يجب.*قبل الإطلاق|yayına alınmadan önce işler/);
  }
});
