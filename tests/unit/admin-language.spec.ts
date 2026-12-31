import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveAdminLocale } from '../../admin/adminLocale';
import { dashboardCopy } from '../../admin/dashboardCopy';
import { adminNumber, adminTime } from '../../admin/format';
import { payoutConfirmCopy } from '../../admin/payoutConfirmCopy';
import { refundCopy } from '../../admin/refundCopy';
import { supportCopy } from '../../admin/supportCopy';
import { ADMIN_TEXTS, adminText } from '../../admin/text';
import { withdrawalCopy } from '../../admin/withdrawalCopy';
import { zhMessages } from '../../admin/zhMessages';
import { messages, type MessageKey } from '../../client/i18n/messages';

const HAN = /[\u4e00-\u9fff]/;
const blanks = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort().join(',');
const sources = readdirSync('admin').filter(name => name.endsWith('.tsx')).map(name => ({ name, text: readFileSync(`admin/${name}`, 'utf8') }));
const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the console language', () => {
  it('is the saved choice, else Chinese for a Chinese browser, else the language the app is in', () => {
    expect(resolveAdminLocale('tr', ['zh-CN'], 'en')).toBe('tr');
    expect(resolveAdminLocale('zh', ['en-US'], 'ar')).toBe('zh');
    expect(resolveAdminLocale(null, ['zh-CN', 'en'], 'en')).toBe('zh');
    expect(resolveAdminLocale('', ['ZH-Hant-TW'], 'ar')).toBe('zh');
    expect(resolveAdminLocale(null, ['en-US', 'zh-CN'], 'en')).toBe('en');
    expect(resolveAdminLocale(null, ['ar-SA'], 'ar')).toBe('ar');
    expect(resolveAdminLocale('de', ['fr-FR'], 'tr')).toBe('tr');
    expect(resolveAdminLocale(null, [], 'en')).toBe('en');
  });

  it('has Chinese for every app message the console draws', () => {
    const used = new Set<MessageKey>();
    const text = sources.map(file => file.text).join('\n') + readFileSync('client/app/AdminRoute.tsx', 'utf8') + readFileSync('client/components/auth/AuthModal.tsx', 'utf8');
    for (const match of text.matchAll(/['"`]([a-zA-Z]+(?:\.[a-zA-Z0-9_]+)+)['"`]/g)) if (match[1] in messages.en) used.add(match[1] as MessageKey);
    const prefixes = [...text.matchAll(/`([a-zA-Z]+(?:\.[a-zA-Z0-9_]+)*\.)\$\{/g)].map(match => match[1]);
    for (const key of Object.keys(messages.en) as MessageKey[]) if (prefixes.some(prefix => key.startsWith(prefix))) used.add(key);
    expect(used.size).toBeGreaterThan(150);
    expect([...used].filter(key => !zhMessages[key]).sort()).toEqual([]);
    for (const [key, zh] of Object.entries(zhMessages)) expect(blanks(zh), key).toBe(blanks(messages.en[key as MessageKey]));
  });

  it('keeps Chinese text on the older pages only as a key with all four forms', () => {
    // These hold their own table of the four languages.
    const ownTables = new Set(['HomeBannerManager.tsx', 'CompanionRegionControl.tsx', 'adminLocale.tsx']);
    const stray: string[] = [];
    for (const file of sources) {
      if (ownTables.has(file.name)) continue;
      const code = withoutComments(file.text);
      const rest = code.replace(/'((?:[^'\\\n]|\\.)*)'/g, (whole, inner: string) => (inner in ADMIN_TEXTS ? "''" : whole));
      for (const line of rest.split('\n')) if (HAN.test(line)) stray.push(`${file.name}: ${line.trim()}`);
    }
    expect(stray).toEqual([]);
    for (const [zh, forms] of Object.entries(ADMIN_TEXTS)) {
      for (const form of forms) {
        expect(form.trim(), zh).not.toBe('');
        expect(HAN.test(form), zh).toBe(false);
        expect(blanks(form), zh).toBe(blanks(zh));
      }
    }
    expect(adminText('zh', '金币欠额 {n}', { n: 5 })).toBe('金币欠额 5');
    expect(adminText('en', '金币欠额 {n}', { n: 5 })).toBe('Coin debt 5');
    expect(adminText('ar', '上一页')).toBe('السابق');
    expect(adminText('tr', '上一页')).toBe('Önceki');
  });

  it('gives every copy table the same entries and blanks in all four languages', () => {
    const paths = (value: unknown, at = ''): Array<[string, string]> => typeof value === 'string' ? [[at, value]]
      : value && typeof value === 'object' ? Object.entries(value).flatMap(([key, inner]) => paths(inner, `${at}.${key}`)) : [];
    for (const copy of [dashboardCopy, supportCopy, refundCopy, withdrawalCopy, payoutConfirmCopy]) {
      const english = new Map(paths(copy.en));
      for (const locale of ['zh', 'ar', 'tr'] as const) {
        const other = new Map(paths(copy[locale]));
        expect([...other.keys()].sort()).toEqual([...english.keys()].sort());
        for (const [path, text] of other) {
          expect(blanks(text), `${locale}${path}`).toBe(blanks(english.get(path)!));
          if (locale !== 'zh') expect(HAN.test(text), `${locale}${path}`).toBe(false);
        }
      }
    }
  });

  it('writes times and numbers one way in every language', () => {
    expect(adminTime(new Date(2026, 11, 13, 21, 4, 59).getTime())).toBe('\u20662026/12/13 21:04\u2069');
    expect(adminTime(new Date(2026, 0, 5, 7, 8).getTime())).toBe('\u20662026/01/05 07:08\u2069');
    expect(adminTime(null)).toBe('—');
    expect(adminNumber(1234567)).toBe('1,234,567');
  });
});
