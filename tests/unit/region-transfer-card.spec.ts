import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { regionCopy } from '../../client/components/RegionChangePanel';
import { describeRate, regionCardCopy, regionCardLanguage, transferErrorMessage } from '../../admin/regionTransferCopy';

const languages = ['en', 'ar', 'tr', 'zh'] as const;

it('gives the card the same complete copy in English, Arabic, Turkish and Chinese', () => {
  const keys = Object.keys(regionCardCopy.zh).sort();
  for (const language of languages) {
    const copy = regionCardCopy[language];
    // en/ar/tr also carry the user-app keys they inherit; the card keys must all be there.
    expect(Object.keys(copy)).toEqual(expect.arrayContaining(keys));
    expect(Object.keys(copy.errors).sort()).toEqual(Object.keys(regionCardCopy.en.errors).sort());
    expect(Object.keys(copy.names).sort()).toEqual(['ar', 'en', 'tr']);
    for (const key of keys) {
      const value = copy[key as keyof typeof copy];
      if (typeof value === 'string') expect(value.trim(), language + '.' + key).not.toBe('');
    }
    for (const text of Object.values(copy.errors)) expect(text.trim()).not.toBe('');
  }
  expect(regionCardCopy.zh.names).toEqual({ ar: '阿语区', tr: '土语区', en: '国际区' });
  for (const language of ['en', 'ar', 'tr'] as const) {
    for (const key of ['admin', 'search', 'user', 'target', 'reason', 'preview', 'confirm', 'done'] as const) {
      expect(regionCardCopy[language][key]).toBe(regionCopy[language][key]);
    }
  }
});

it('follows the app locale for Arabic and Turkish and a Chinese browser otherwise', () => {
  expect(regionCardLanguage('ar', 'zh-CN')).toBe('ar');
  expect(regionCardLanguage('tr', 'zh-CN')).toBe('tr');
  expect(regionCardLanguage('en', 'zh-CN')).toBe('zh');
  expect(regionCardLanguage('en', 'zh')).toBe('zh');
  expect(regionCardLanguage('en', 'ZH-Hant-TW')).toBe('zh');
  expect(regionCardLanguage('en', 'en-US')).toBe('en');
  expect(regionCardLanguage('en', 'zhx')).toBe('en');
  expect(regionCardLanguage('en')).toBe('en');
});

it('turns the API fraction into a readable rate without changing any coin amount', () => {
  expect(describeRate('100/100')).toEqual({ value: '1', exact: true });
  expect(describeRate('127/200')).toEqual({ value: '0.635', exact: true });
  expect(describeRate('5/2')).toEqual({ value: '2.5', exact: true });
  expect(describeRate('486/381')).toEqual({ value: '1.2756', exact: false });
  expect(describeRate('200/127')).toEqual({ value: '1.5748', exact: false });
  expect(describeRate('1/3')).toEqual({ value: '0.3333', exact: false });
  expect(describeRate('2/3')).toEqual({ value: '0.6667', exact: false });
  expect(describeRate('900719925474099100/900719925474099100')).toEqual({ value: '1', exact: true });
  // Not displayable as a decimal: the card falls back to the raw fraction.
  for (const raw of ['0/5', '1/0', '1/100000', '', '1.5/2', '-1/2', '1/2/3', 'abc']) expect(describeRate(raw), raw).toBeNull();

  expect(regionCardCopy.zh.rateLine({ from: '阿语区', to: '土语区', value: '0.635', exact: true })).toBe('1 阿语区金币 = 0.635 土语区金币');
  expect(regionCardCopy.en.rateLine({ from: 'Turkish region', to: 'International region', value: '1.2756', exact: false }))
    .toBe('1 coin in the Turkish region ≈ 1.2756 coins in the International region');
  expect(regionCardCopy.ar.rateLine({ from: 'المنطقة العربية', to: 'المنطقة التركية', value: '0.635', exact: true }))
    .toBe('1 عملة في المنطقة العربية = 0.635 عملة في المنطقة التركية');
  expect(regionCardCopy.tr.rateLine({ from: 'Arapça bölgesi', to: 'Türkçe bölgesi', value: '0.635', exact: true }))
    .toBe('Arapça bölgesi için 1 jeton = Türkçe bölgesi için 0.635 jeton');
  expect(regionCardCopy.zh.basisLine({ region: '土语区', amount: '2 USD', coins: '127' })).toBe('土语区：2 USD = 127 金币');
});

it('explains every code the transfer endpoints return and keeps the generic text for the rest', () => {
  const routes = readFileSync('backend/routes/regions.ts', 'utf8');
  const table = /const statusFor[^{]*\{([^}]*)\}/.exec(routes)?.[1] ?? '';
  const returned = [...table.matchAll(/([A-Z_]+):/g)].map(match => match[1]);
  expect(returned).toEqual(expect.arrayContaining(['REGION_REQUEST_EXPIRED', 'REGION_ASSETS_CHANGED', 'REGION_ASSETS_PENDING',
    'REGION_BALANCE_INVALID', 'REGION_DELETION_PENDING', 'REGION_REVIEW_FORBIDDEN']));
  // Body validation on the two transfer routes, and the admin gate in front of them.
  for (const code of ['REGION_REQUEST_INVALID', 'REGION_CONFIRMATION_REQUIRED']) expect(routes).toContain(`'${code}'`);
  const codes = [...returned, 'REGION_REQUEST_INVALID', 'REGION_CONFIRMATION_REQUIRED', 'AUTH_PERMISSION_DENIED', 'AUTH_ADMIN_ONLY', 'AUTH_UNAUTHORIZED'];
  for (const language of languages) {
    const copy = regionCardCopy[language];
    for (const code of codes) {
      const text = transferErrorMessage(copy, new Error(code));
      expect(text, language + ' ' + code).toBe(copy.errors[code]);
      expect(text).not.toContain(copy.failed);
      expect(text).not.toMatch(/[A-Z]{2,}_[A-Z_]+/);
    }
    // Different causes read differently.
    const distinct = new Set(['REGION_REQUEST_EXPIRED', 'REGION_ASSETS_CHANGED', 'REGION_ASSETS_PENDING', 'REGION_BALANCE_INVALID',
      'REGION_DELETION_PENDING', 'AUTH_PERMISSION_DENIED'].map(code => copy.errors[code]));
    expect(distinct.size).toBe(6);
    expect(transferErrorMessage(copy, new Error('REGION_SOMETHING_NEW'))).toBe(copy.failed + ' (REGION_SOMETHING_NEW)');
    expect(transferErrorMessage(copy, new Error('HTTP 502: API returned HTML'))).toBe(copy.failed);
    expect(transferErrorMessage(copy, new Error('toString'))).toBe(copy.failed);
    expect(transferErrorMessage(copy, 'not an error')).toBe(copy.failed);
  }
});
