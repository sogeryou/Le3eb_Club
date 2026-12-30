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
import { CONTENT_WORDLIST_BLOCKED_CODE, contentWordlistFields } from '../../shared/moderation.js';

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

describe('contentWordlist startup in production and elsewhere', () => {
  const dirs: string[] = [];
  afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });
  const file = (content: string) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'le3eb-wordlist-unit-'));
    dirs.push(dir);
    const filePath = path.join(dir, 'wordlist.json');
    writeFileSync(filePath, content, 'utf8');
    return filePath;
  };
  const missing = path.join(tmpdir(), 'non-existent-le3eb-wordlist-67890.json');
  const broken = () => file('{ "en": ["badword_en_test" ');
  const wrongShape = () => file(JSON.stringify({ en: [{ word: 'badword_en_test' }], ar: [], tr: [] }));

  it('stops startup in production when the configured file is missing or malformed, and says why', () => {
    const log = { info: vi.fn(), warn: vi.fn() };
    for (const [target, reason] of [[missing, /not found/], [broken(), /Invalid JSON/], [wrongShape(), /schema/]] as const) {
      let thrown: unknown;
      try {
        loadContentWordlistFromEnv(target, log, { production: true });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(ContentWordlistConfigError);
      expect(String(thrown)).toMatch(reason);
      expect(String(thrown)).toContain('CONTENT_WORDLIST_PATH');
      expect(String(thrown)).toContain(target);
      expect(String(thrown)).not.toContain('badword_en_test');
    }
  });

  it('only warns outside production for the same problems, and when the variable is unset anywhere', () => {
    for (const [target, event] of [[missing, 'content_wordlist_missing'], [broken(), 'content_wordlist_invalid'], [wrongShape(), 'content_wordlist_invalid']] as const) {
      const log = { info: vi.fn(), warn: vi.fn() };
      const filter = loadContentWordlistFromEnv(target, log, { production: false });
      expect(filter.stats.total).toBe(0);
      expect(log.warn).toHaveBeenCalledWith(expect.objectContaining({ event }), expect.any(String));
      expect(JSON.stringify(log.warn.mock.calls)).not.toContain('badword_en_test');
    }
    const log = { info: vi.fn(), warn: vi.fn() };
    expect(loadContentWordlistFromEnv('  ', log, { production: true }).stats.total).toBe(0);
    expect(log.warn).toHaveBeenCalledWith(expect.objectContaining({ event: 'content_wordlist_disabled' }), expect.any(String));
  });

  it('loads a file that mixes plain terms and marked terms', () => {
    const log = { info: vi.fn(), warn: vi.fn() };
    const filter = loadContentWordlistFromEnv(
      file(JSON.stringify({ version: 2, en: ['flam', { term: 'zorkblat', inflect: true }], ar: [], tr: [{ term: 'yasakifade' }] })),
      log, { production: true });
    expect(filter.stats).toMatchObject({ en: 2, tr: 1, total: 3 });
    expect(filter.isBlocked('two zorkblats')).toBe(true);
  });
});

describe('contentWordlist prefixes and endings', () => {
  const filter = createContentWordlistFilter({
    en: ['flam', { term: 'zorkblat', inflect: true }, { term: 'zib', inflect: true }, { term: 'mock phrase', inflect: true }],
    ar: ['ممنوعتجريبي', 'زرك', 'عبارة وهمية'],
    tr: [{ term: 'yasakifade', inflect: true }, { term: 'denemezik', inflect: true }, { term: 'zık', inflect: true }, 'yasaklıtest'],
  });
  const blocked = (text: string) => filter.isBlocked(text);

  it('recognises the Arabic article and conjunction prefixes', () => {
    for (const prefix of ['ال', 'وال', 'بال', 'فال', 'كال', 'لل', 'ولل', 'وبال']) {
      expect(blocked(`هذا ${prefix}ممنوعتجريبي هنا`), prefix).toBe(true);
      expect(blocked(`${prefix}زرك`), prefix).toBe(true);
    }
    expect(blocked('وممنوعتجريبي')).toBe(true);
    expect(blocked('فممنوعتجريبي')).toBe(true);
    expect(blocked('الْمَمْنُوعتَجْرِيبِي')).toBe(true);
    expect(blocked('هذه العبارة الوهمية')).toBe(true);
  });

  it('does not treat a bare conjunction before a three-letter term, or other leading letters, as a prefix', () => {
    expect(blocked('وزرك')).toBe(false);
    expect(blocked('مزرك')).toBe(false);
    expect(blocked('سممنوعتجريبي')).toBe(false);
    expect(blocked('ممنوعتجريبيات')).toBe(false);
  });

  it('recognises Turkish plural and person endings on marked terms only', () => {
    for (const word of ['yasakifadeler', 'yasakifadesin', 'yasakifadelerimiz', 'yasakifadesiniz', 'denemezikler', 'denemezikim', 'DENEMEZİKLER']) {
      expect(blocked(`bu ${word} burada`), word).toBe(true);
    }
    expect(blocked('yasaklıtestler')).toBe(false);
    expect(blocked('yasakifadeci')).toBe(false);
    expect(blocked('önyasakifade')).toBe(false);
  });

  it('recognises English plurals on marked terms only', () => {
    expect(blocked('two zorkblats')).toBe(true);
    expect(blocked('many ZORKBLATES')).toBe(true);
    expect(blocked('a mock phrases list')).toBe(true);
    expect(blocked('two flams')).toBe(false);
    expect(blocked('zorkblating')).toBe(false);
    expect(blocked('mocks phrase')).toBe(false);
  });

  it('never expands a short term, even when it is marked', () => {
    expect(blocked('zib')).toBe(true);
    expect(blocked('zibs')).toBe(false);
    expect(blocked('zık')).toBe(true);
    expect(blocked('zıklar')).toBe(false);
  });
});

describe('rejectIfWordlistBlocked on edits', () => {
  const filter = createContentWordlistFilter(FAKE_WORDLIST);
  const res = {} as unknown as import('express').Response;

  it('skips text the request leaves as it was, and still checks text it changes', () => {
    const sendError = vi.fn();
    const ctx = { contentWordlist: filter, sendError };
    expect(rejectIfWordlistBlocked(ctx, res, 'bio', 'old flam bio', 'old flam bio')).toBe(false);
    expect(rejectIfWordlistBlocked(ctx, res, 'bio', ' old flam bio ', 'old flam bio')).toBe(false);
    expect(sendError).not.toHaveBeenCalled();
    expect(rejectIfWordlistBlocked(ctx, res, 'bio', 'new flam bio', 'old flam bio')).toBe(true);
    expect(rejectIfWordlistBlocked(ctx, res, 'bio', 'new flam bio', undefined)).toBe(true);
    expect(rejectIfWordlistBlocked(ctx, res, 'bio', 'new flam bio', null)).toBe(true);
    expect(sendError).toHaveBeenCalledTimes(3);
  });
});

describe('rejectIfWordlistBlocked field contract', () => {
  const filter = createContentWordlistFilter(FAKE_WORDLIST);

  it.each(contentWordlistFields)(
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
