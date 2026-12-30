import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ContentWordlistConfigError,
  createContentWordlistFilter,
  loadContentWordlistFromEnv,
  loadContentWordlistFromFile,
  normalizeArabicText,
  normalizeStandardText,
  normalizeTurkishText,
  rejectIfWordlistBlocked,
} from '../../backend/domain/contentWordlist.js';
import { CONTENT_WORDLIST_BLOCKED_CODE } from '../../shared/moderation.js';

// Strictly synthetic placeholder terms only (this repository is public).
const FAKE_WORDLIST = {
  en: ['badword_en_test', 'flam', 'zork', 'globb', 'baditem', 'mock phrase'],
  ar: ['كلمة_اختبار', 'ممنوعتجريبي', 'مؤقت_وهمي', 'مئوي_وهمي'],
  tr: ['yasak_ornek', 'yasakifade', 'yasaklıtest', 'denemezik'],
};

describe('contentWordlist normalization', () => {
  it('folds English/standard case and Turkish dotted I cleanly without combining-dot artifacts', () => {
    expect(normalizeStandardText('BADITEM')).toBe('baditem');
    expect(normalizeStandardText('Badİtem')).toBe('baditem');
    expect(normalizeStandardText('i\u0307tem')).toBe('item');
    expect(normalizeStandardText('ｓｐａｍ')).toBe('spam');
  });

  it('folds Turkish dotted and dotless I/i accurately while keeping dotless ı distinct from i', () => {
    expect(normalizeTurkishText('YASAKİFADE')).toBe('yasakifade');
    expect(normalizeTurkishText('YASAKLITEST')).toBe('yasaklıtest');
    expect(normalizeTurkishText('IŞIK')).toBe('ışık');
    expect(normalizeTurkishText('sık')).toBe('sık');
    expect(normalizeTurkishText('sik')).toBe('sik');
    expect(normalizeTurkishText('sık')).not.toBe(normalizeTurkishText('sik'));
  });

  it('normalizes Arabic harakat, tatweel, Alef, Ya/Alef Maqsura, Ta Marbuta, and Hamza variants', () => {
    expect(normalizeArabicText('كَلِمَةُـ إِخْتِبَار')).toBe('كلمه اختبار');
    expect(normalizeArabicText('أإآٱ')).toBe('اااا');
    expect(normalizeArabicText('على ى ی ک')).toBe('علي ي ي ك');
    expect(normalizeArabicText('تجربة')).toBe('تجربه');
    expect(normalizeArabicText('مؤقت مئوي')).toBe('موقت ميوي');
    expect(normalizeArabicText('مـمـنـوعـتـجـريـبـي')).toBe('ممنوعتجريبي');
  });
});

describe('contentWordlist matching and anti-obfuscation', () => {
  const filter = createContentWordlistFilter(FAKE_WORDLIST);

  it('blocks direct matches in English, Arabic, and Turkish', () => {
    expect(filter.isBlocked('This contains badword_en_test here')).toBe(true);
    expect(filter.isBlocked('Please avoid flam!')).toBe(true);
    expect(filter.isBlocked('هذا النص فيه كلمة_اختبار الآن')).toBe(true);
    expect(filter.isBlocked('Bu mesajda yasak_ornek var')).toBe(true);
    expect(filter.isBlocked('Using mock phrase in a sentence')).toBe(true);
  });

  it('blocks Turkish dotted/dotless case variations without false positives on minimal pairs', () => {
    expect(filter.isBlocked('YASAKİFADE')).toBe(true);
    expect(filter.isBlocked('yasakİfade')).toBe(true);
    expect(filter.isBlocked('YASAKLITEST')).toBe(true);
    expect(filter.isBlocked('BADİTEM')).toBe(true);
    // Dotless ı stays distinct from dotted i so normal Turkish words like sık do not match i-terms
    expect(filter.isBlocked('denemezık')).toBe(false);
    expect(filter.isBlocked('DENEMEZIK')).toBe(false);
    expect(filter.isBlocked('DENEMEZİK')).toBe(true);
  });

  it('blocks Arabic harakat, tatweel, Alef, Ya/Alef Maqsura, Ta Marbuta, and Hamza variants', () => {
    expect(filter.isBlocked('كَلِمَةُ إِخْتِبَار')).toBe(true);
    expect(filter.isBlocked('كلمه اختبار')).toBe(true);
    expect(filter.isBlocked('مـمـنـوعـتـجـريـبـى')).toBe(true);
    expect(filter.isBlocked('موقت وهمي')).toBe(true);
    expect(filter.isBlocked('ميوي وهمى')).toBe(true);
    expect(filter.isBlocked('مممممنوعتجريبي')).toBe(true);
  });

  it('blocks repeated characters (3+) while preserving normal double-letter words', () => {
    expect(filter.isBlocked('flaaaam')).toBe(true);
    expect(filter.isBlocked('zzzoooorkkk')).toBe(true);
    expect(filter.isBlocked('globbbb')).toBe(true);
    expect(filter.isBlocked('yasaaakifade')).toBe(true);
    // Double-letter words must NOT falsely match single-letter terms, and single-letter must NOT match double-letter terms
    expect(filter.isBlocked('zoork')).toBe(false);
    expect(filter.isBlocked('glob')).toBe(false);
  });

  it('blocks inserted spaces, punctuation separators, and zero-width characters', () => {
    expect(filter.isBlocked('f l a m')).toBe(true);
    expect(filter.isBlocked('this is a f l a m test')).toBe(true);
    expect(filter.isBlocked('f.l.a.m')).toBe(true);
    expect(filter.isBlocked('fl.am')).toBe(true);
    expect(filter.isBlocked('f-l-a-m')).toBe(true);
    expect(filter.isBlocked('f_l_a_m')).toBe(true);
    expect(filter.isBlocked('f * l * a * m')).toBe(true);
    expect(filter.isBlocked('f\u200Bl\u200Ca\u200Dm')).toBe(true);
    expect(filter.isBlocked('f\uFEFFl\u00ADam')).toBe(true);
    expect(filter.isBlocked('f l aaa m')).toBe(true);
    expect(filter.isBlocked('f l a a a m')).toBe(true);
    expect(filter.isBlocked('م م ن و ع ت ج ر ي ب ي')).toBe(true);
    expect(filter.isBlocked('y.a.s.a.k.i.f.a.d.e')).toBe(true);
    expect(filter.isBlocked('★flam★')).toBe(true);
    expect(filter.isBlocked('flam123')).toBe(true);
  });

  it('does NOT falsely block Scunthorpe substrings or normal EN/AR/TR sentences', () => {
    // Substring / word-boundary protection
    expect(filter.isBlocked('inflammable flaming preflam rezzorked globber')).toBe(false);
    expect(filter.isBlocked('بممنوعتجريبي')).toBe(false);
    expect(filter.isBlocked('yasakifadesiz')).toBe(false);

    // Normal everyday sentences in EN, AR, and TR
    expect(filter.isBlocked('Looking for a friendly PUBG Mobile duo tonight, I read a good book and now ready to play!')).toBe(false);
    expect(filter.isBlocked('أهلاً بكم جميعاً! أبحث عن فريق للعب ببجي موبايل أو فالورانت الليلة مع الأصدقاء.')).toBe(false);
    expect(filter.isBlocked('Sık sık Valorant ve PUBG oynuyorum, İstanbul sunucusunda takım arkadaşı arıyorum!')).toBe(false);
    expect(filter.isBlocked('★Nova_99★')).toBe(false);
    expect(filter.isBlocked('لُعبة ١٢')).toBe(false);
    expect(filter.isBlocked('')).toBe(false);
  });
});

describe('contentWordlist config loading and warnings', () => {
  const tempDirs: string[] = [];
  afterEach(() => {
    while (tempDirs.length) {
      rmSync(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  function makeTempFile(name: string, content: string) {
    const dir = mkdtempSync(path.join(tmpdir(), 'le3eb-wordlist-unit-'));
    tempDirs.push(dir);
    const filePath = path.join(dir, name);
    writeFileSync(filePath, content, 'utf8');
    return filePath;
  }

  it('warns and returns an empty filter when CONTENT_WORDLIST_PATH is unset', () => {
    const log = { info: vi.fn(), warn: vi.fn() };
    const filter = loadContentWordlistFromEnv(undefined, log);
    expect(filter.stats.total).toBe(0);
    expect(filter.isBlocked('badword_en_test')).toBe(false);
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'content_wordlist_disabled', reason: 'env_not_configured' }),
      expect.any(String),
    );
  });

  it('warns and returns an empty filter when the configured file does not exist', () => {
    const log = { info: vi.fn(), warn: vi.fn() };
    const missing = path.join(tmpdir(), 'non-existent-le3eb-wordlist-12345.json');
    const filter = loadContentWordlistFromEnv(missing, log);
    expect(filter.stats.total).toBe(0);
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'content_wordlist_missing', reason: 'file_not_found' }),
      expect.any(String),
    );
  });

  it('warns when the configured file is valid JSON but has zero usable terms', () => {
    const log = { info: vi.fn(), warn: vi.fn() };
    const filePath = makeTempFile('empty.json', JSON.stringify({ version: 1, en: ['  '], ar: [], tr: [] }));
    const filter = loadContentWordlistFromEnv(filePath, log);
    expect(filter.stats.total).toBe(0);
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'content_wordlist_empty', reason: 'no_terms' }),
      expect.any(String),
    );
  });

  it('loads valid config and logs only counts without echoing terms', () => {
    const log = { info: vi.fn(), warn: vi.fn() };
    const filePath = makeTempFile('valid.json', JSON.stringify({ version: 1, ...FAKE_WORDLIST }));
    const filter = loadContentWordlistFromEnv(filePath, log);
    expect(filter.stats.en).toBe(FAKE_WORDLIST.en.length);
    expect(filter.stats.ar).toBe(FAKE_WORDLIST.ar.length);
    expect(filter.stats.tr).toBe(FAKE_WORDLIST.tr.length);
    expect(filter.isBlocked('badword_en_test')).toBe(true);
    expect(log.info).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'content_wordlist_loaded',
        counts: expect.objectContaining({ en: FAKE_WORDLIST.en.length, ar: FAKE_WORDLIST.ar.length, tr: FAKE_WORDLIST.tr.length }),
      }),
      expect.any(String),
    );
    const serializedLogs = JSON.stringify(log.info.mock.calls);
    expect(serializedLogs).not.toContain('badword_en_test');
    expect(serializedLogs).not.toContain('كلمة_اختبار');
    expect(serializedLogs).not.toContain('yasak_ornek');
  });

  it('fails fast with ContentWordlistConfigError on malformed JSON or invalid schema', () => {
    const badJsonPath = makeTempFile('broken.json', '{ "en": ["badword_en_test" ');
    expect(() => loadContentWordlistFromFile(badJsonPath)).toThrow(ContentWordlistConfigError);

    const badSchemaPath = makeTempFile('bad-schema.json', JSON.stringify({ en: 'not-an-array', ar: [], tr: [] }));
    expect(() => loadContentWordlistFromFile(badSchemaPath)).toThrow(ContentWordlistConfigError);

    // Error message must never leak file contents
    try {
      loadContentWordlistFromFile(badJsonPath);
    } catch (error) {
      expect(String(error)).not.toContain('badword_en_test');
    }
  });
});

describe('rejectIfWordlistBlocked field contract', () => {
  const filter = createContentWordlistFilter(FAKE_WORDLIST);

  it.each(['content', 'username', 'bio', 'intro', 'introduction', 'coverIntro', 'nickname', 'style'] as const)(
    'rejects blocked text with 422 CONTENT_WORDLIST_BLOCKED and details.field=%s without leaking matched term',
    field => {
      const sendError = vi.fn();
      const ctx = { contentWordlist: filter, sendError };
      const res = {} as unknown as import('express').Response;

      expect(rejectIfWordlistBlocked(ctx, res, field, 'Clean friendly text')).toBe(false);
      expect(sendError).not.toHaveBeenCalled();

      expect(rejectIfWordlistBlocked(ctx, res, field, 'Contains badword_en_test here')).toBe(true);
      expect(sendError).toHaveBeenCalledWith(
        res,
        422,
        CONTENT_WORDLIST_BLOCKED_CODE,
        'Content contains prohibited language',
        { field },
      );
      expect(JSON.stringify(sendError.mock.calls)).not.toContain('badword_en_test');
    },
  );
});
