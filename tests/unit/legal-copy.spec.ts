import { describe, expect, it } from 'vitest';
import { LEGAL_CONTACT_EMAIL, LEGAL_OPERATOR, legalCopy } from '../../client/views/legalCopy.js';
import { formatEffectiveDate } from '../../client/views/legalEffectiveDate.js';

const languages = ['en', 'zh-CN', 'ar', 'tr'] as const;
const allText = (lang: typeof languages[number]) => JSON.stringify(legalCopy[lang]);

describe('legal copy', () => {
  it('uses the decided operator and contact, with no placeholders or Chinese outside zh-CN', () => {
    expect(LEGAL_OPERATOR).toBe('Laeeb');
    expect(LEGAL_CONTACT_EMAIL).toBe('support@le3eb.club');
    for (const lang of languages) {
      const text = allText(lang);
      expect(text).not.toMatch(/待填|\[TBD\]|TODO/);
      expect(text).toContain(LEGAL_CONTACT_EMAIL);
      if (lang !== 'zh-CN') expect(text).not.toMatch(/[一-鿿]/);
    }
  });

  it('does not name technical components in user-facing text', () => {
    for (const lang of languages) expect(allText(lang)).not.toMatch(/\b(Redis|S3|Sentry|JSON|Resend|R2|Cloudflare|Railway|snapshots?|Google subject)\b/i);
  });

  it('keeps the four languages in sync section by section', () => {
    for (const kind of ['privacySections', 'termsSections'] as const) {
      const shape = (lang: typeof languages[number]) => legalCopy[lang][kind].map(s => s.body.map(b => typeof b === 'string' ? 'p' : b.length));
      for (const lang of languages) expect(shape(lang)).toEqual(shape('en'));
    }
  });
});

describe('owner-confirmed legal decisions', () => {
  const policy = {
    en: { law: /Singapore/, courts: /courts of Singapore/, month: /one month/, floor: /US\$100/, injury: /death or personal injury/, fraud: /fraud/, deletion: /30 days/, security: /1 year/, finance: /5 years/, settings: /Settings/, unavailable: /not available in this version/ },
    'zh-CN': { law: /新加坡法律/, courts: /新加坡法院/, month: /一个月/, floor: /100 美元/, injury: /死亡或人身伤害/, fraud: /欺诈/, deletion: /30 天/, security: /1 年/, finance: /5 年/, settings: /设置/, unavailable: /当前版本尚不可用/ },
    ar: { law: /قوانين سنغافورة/, courts: /محاكم سنغافورة/, month: /الشهر الواحد/, floor: /100 دولار أمريكي/, injury: /الوفاة أو الإصابة الشخصية/, fraud: /الاحتيال/, deletion: /30 يوماً/, security: /سنة واحدة/, finance: /5 سنوات/, settings: /الإعدادات/, unavailable: /غير متاح في هذا الإصدار/ },
    tr: { law: /Singapur hukukuna/, courts: /Singapur mahkemeleri/, month: /bir ay/, floor: /100 ABD doları/, injury: /ölüm veya bedensel yaralanma/, fraud: /dolandırıcılık/, deletion: /30 gün/, security: /1 yıl/, finance: /5 yıl/, settings: /Ayarlar/, unavailable: /bu sürümde kullanılamaz/ },
  };
  for (const lang of languages) {
    it(`${lang} preserves the Singapore law, liability carve-outs, retention and deletion launch dependency`, () => {
      const copy = legalCopy[lang]; const requirements = policy[lang];
      const privacy = JSON.stringify(copy.privacySections); const terms = JSON.stringify(copy.termsSections);
      for (const key of ['law', 'courts', 'month', 'floor', 'injury', 'fraud'] as const) expect(terms).toMatch(requirements[key]);
      for (const key of ['deletion', 'security', 'finance', 'settings', 'unavailable'] as const) expect(privacy).toMatch(requirements[key]);
      expect(terms).not.toMatch(/12 months|12 个月|12 ay|الاثني عشر/);
    });
  }
});

describe('formatEffectiveDate', () => {
  it('returns null when unset or invalid so the page shows the launch-day wording', () => {
    for (const value of [undefined, '', '  ', '2027-02-30', '15/01/2027', 'launch']) expect(formatEffectiveDate(value, 'en')).toBeNull();
  });
  it('formats a configured launch day per language without timezone drift', () => {
    expect(formatEffectiveDate('2027-01-15', 'en')).toBe('January 15, 2027');
    expect(formatEffectiveDate('2027-01-15', 'zh-CN')).toBe('2027年1月15日');
    expect(formatEffectiveDate(' 2027-01-15 ', 'tr')).toBe('15 Ocak 2027');
    expect(formatEffectiveDate('2027-01-15', 'ar')).toMatch(/يناير/);
  });
});

it('keeps the liability floor comparison and mandatory rights in every language', () => {
  for (const [lang, greater, consumer] of [
    ['en', 'greater of', 'mandatory consumer rights'], ['zh-CN', '较高者', '强制性消费者权利'],
    ['ar', 'المبلغ الأعلى', 'حقوقك الإلزامية كمستهلك'], ['tr', 'yüksek olanıyla', 'emredici tüketici haklarınız'],
  ] as const) {
    const text = JSON.stringify(legalCopy[lang].termsSections);
    expect(text).toContain(greater); expect(text).toContain(consumer);
  }
});

it('describes removal of the departing user’s own chat bodies and a deletion notice without claiming the feature is available', () => {
  const cases = {
    en: ['chat messages you sent', 'deletion notice', 'not available in this version'],
    'zh-CN': ['你本人发出的聊天正文', '删除提示', '当前版本尚不可用'],
    ar: ['نصوص رسائل الدردشة التي أرسلتها', 'إشعاراً بالحذف', 'غير متاح في هذا الإصدار'],
    tr: ['sizin gönderdiğiniz sohbet mesajlarının metinleri', 'silinme bildirimi', 'bu sürümde kullanılamaz'],
  };
  for (const lang of languages) for (const fragment of cases[lang]) expect(JSON.stringify(legalCopy[lang].privacySections)).toContain(fragment);
});
