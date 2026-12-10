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
