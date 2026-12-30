import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { z } from 'zod';
import { CONTENT_WORDLIST_BLOCKED_CODE, type ContentWordlistField } from '../../shared/moderation.js';
import type { AppContext } from '../app/context.js';

export type WordlistLanguage = 'en' | 'ar' | 'tr';

/**
 * One wordlist entry. A plain string matches as written. `{ term, inflect: true }` also matches the
 * common endings of its language: English plural (`s`, `es`); Turkish plural and person endings.
 * Marked terms shorter than {@link INFLECT_MIN_CHARS} letters are matched as written only.
 */
export type WordlistEntry = string | { readonly term: string; readonly inflect?: boolean };

export interface WordlistConfigInput {
  en?: readonly WordlistEntry[];
  ar?: readonly WordlistEntry[];
  tr?: readonly WordlistEntry[];
}

/** Shortest term (in letters) whose marked endings are matched. */
export const INFLECT_MIN_CHARS = 4;
/** Shortest Arabic term matched behind an article (`ال`, `وال`, `بال`…); a bare conjunction needs one letter more. */
export const ARABIC_PREFIX_MIN_CHARS = 3;

export interface ContentWordlistStats {
  en: number;
  ar: number;
  tr: number;
  total: number;
}

export interface ContentWordlistFilter {
  isBlocked(text: string): boolean;
  readonly stats: ContentWordlistStats;
}

export interface WordlistLogger {
  info(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
}

export class ContentWordlistConfigError extends Error {
  readonly filePath: string;
  constructor(filePath: string, message: string) {
    super(message);
    this.name = 'ContentWordlistConfigError';
    this.filePath = filePath;
  }
}

const WordlistEntrySchema = z.union([
  z.string(),
  z.object({ term: z.string(), inflect: z.boolean().optional() }).strict(),
]);

export const ContentWordlistFileSchema = z.object({
  version: z.number().int().positive().optional(),
  updatedAt: z.string().optional(),
  notes: z.string().optional(),
  reviewed: z.boolean().optional(),
  en: z.array(WordlistEntrySchema).default([]),
  ar: z.array(WordlistEntrySchema).default([]),
  tr: z.array(WordlistEntrySchema).default([]),
}).strict();

// Zero-width, bidi format, soft-hyphen, and joiner characters (alternation avoids misleading-character-class lint on ZWJ).
const INVISIBLE_CHARS_RE = /(?:\u200D|[\u00AD\u061C\u180E\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF])/gu;
// Arabic tatweel (kashida); all Arabic harakat/diacritics and combining grapheme joiner (\u034F) are stripped by \p{Mn}.
const ARABIC_TATWEEL_RE = /\u0640/gu;
const COMBINING_MARKS_RE = /\p{Mn}/gu;
const TOKEN_RE = /[\p{L}\p{Nd}]+/gu;
const LETTER_RUN_RE = /\p{L}+/gu;
const NON_WORD_RE = /[^\p{L}\p{Nd}]+/gu;
const HAS_LETTER_RE = /\p{L}/u;
const HAS_DIGIT_RE = /\p{Nd}/u;
const PURE_LETTERS_RE = /^\p{L}+$/u;

export function normalizeArabicText(value: string): string {
  return value
    .normalize('NFKC')
    .replace(INVISIBLE_CHARS_RE, '')
    .replace(ARABIC_TATWEEL_RE, '')
    .replace(COMBINING_MARKS_RE, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/[ىی]/gu, 'ي')
    .replace(/ة/gu, 'ه')
    .replace(/ؤ/gu, 'و')
    .replace(/ئ/gu, 'ي')
    .replace(/ک/gu, 'ك');
}

export function normalizeStandardText(value: string): string {
  const folded = value
    .normalize('NFKC')
    .replace(INVISIBLE_CHARS_RE, '')
    .replace(/İ/gu, 'i')
    .replace(/I/gu, 'i')
    .toLowerCase();
  return normalizeArabicText(folded);
}

export function normalizeTurkishText(value: string): string {
  return value
    .normalize('NFKC')
    .replace(INVISIBLE_CHARS_RE, '')
    .replace(/İ/gu, 'i')
    .replace(/I/gu, 'ı')
    .toLowerCase()
    .replace(COMBINING_MARKS_RE, '');
}

type CharRun = readonly [char: string, count: number];

interface CompiledWord {
  readonly runs: readonly CharRun[];
  readonly skeleton: string;
  readonly charLength: number;
  readonly lettersOnly: boolean;
  /** Which endings this term also matches with, when it was marked and is long enough. */
  readonly endings: Endings | null;
  /** Arabic-script term: also matched behind the article and conjunction prefixes. */
  readonly arabic: boolean;
}

interface CompiledPhrase {
  readonly words: readonly CompiledWord[];
  readonly joined: CompiledWord;
}

type Endings = 'en' | 'tr';
type AffixRule = { endings?: Endings; arabicPrefix?: boolean; minTermChars?: number };

const ARABIC_WORD_RE = /^\p{Script=Arabic}+$/u;
// Written the way normalizeArabicText leaves them. Article forms first, then the bare conjunctions.
const ARABIC_ARTICLE_PREFIXES = ['وبال', 'فبال', 'وكال', 'ولل', 'فلل', 'وال', 'فال', 'بال', 'كال', 'لل', 'ال'];
const ARABIC_CONJUNCTION_PREFIXES = ['و', 'ف'];
const ENGLISH_ENDINGS = ['es', 's'];
const TURKISH_PLURALS = ['lar', 'ler'];
// Possessive and person endings in their vowel-harmony variants (lowercase, as normalizeTurkishText leaves them).
const TURKISH_PERSON_ENDINGS = [
  'sınız', 'siniz', 'sunuz', 'sünüz', 'ımız', 'imiz', 'umuz', 'ümüz', 'ınız', 'iniz', 'unuz', 'ünüz',
  'mız', 'miz', 'muz', 'müz', 'nız', 'niz', 'nuz', 'nüz', 'sın', 'sin', 'sun', 'sün', 'yım', 'yim', 'yum', 'yüm',
  'yız', 'yiz', 'yuz', 'yüz', 'ım', 'im', 'um', 'üm', 'ın', 'in', 'un', 'ün', 'ız', 'iz', 'uz', 'üz',
  'sı', 'si', 'su', 'sü', 'ı', 'i', 'u', 'ü', 'm', 'n',
];

/** The word with one ending of the given kind removed: every way it could be a marked term plus an ending. */
function stemsOf(word: string, endings: Endings): string[] {
  const stems = new Set<string>();
  const strip = (from: string, list: readonly string[], into: Set<string>) => {
    for (const ending of list) {
      if (from.length > ending.length && from.endsWith(ending)) into.add(from.slice(0, -ending.length));
    }
  };
  if (endings === 'en') {
    strip(word, ENGLISH_ENDINGS, stems);
  } else {
    // stem + plural, stem + person, stem + plural + person (plural endings are also the third-person plural).
    const withoutPerson = new Set<string>();
    strip(word, TURKISH_PERSON_ENDINGS, withoutPerson);
    strip(word, TURKISH_PLURALS, stems);
    for (const stem of withoutPerson) {
      stems.add(stem);
      strip(stem, TURKISH_PLURALS, stems);
    }
  }
  return [...stems];
}

/** The word with an Arabic article or conjunction prefix removed, with the shortest term each may reveal. */
function withoutArabicPrefix(word: string): { rest: string; minTermChars: number }[] {
  if (!ARABIC_WORD_RE.test(word)) return [];
  const found: { rest: string; minTermChars: number }[] = [];
  for (const prefix of ARABIC_ARTICLE_PREFIXES) {
    if (word.length > prefix.length && word.startsWith(prefix)) found.push({ rest: word.slice(prefix.length), minTermChars: ARABIC_PREFIX_MIN_CHARS });
  }
  for (const prefix of ARABIC_CONJUNCTION_PREFIXES) {
    if (word.length > prefix.length && word.startsWith(prefix)) found.push({ rest: word.slice(prefix.length), minTermChars: ARABIC_PREFIX_MIN_CHARS + 1 });
  }
  return found;
}

interface CompiledBucket {
  readonly normalize: (text: string) => string;
  readonly singleIndex: Map<string, CompiledWord[]>;
  readonly phraseIndex: Map<string, CompiledPhrase[]>;
  readonly joinedPhraseIndex: Map<string, CompiledWord[]>;
  readonly maxSpacedChars: number;
  readonly termCount: number;
  /** The endings marked terms of this bucket take, if any term is marked. */
  readonly endings: Endings[];
  readonly hasArabic: boolean;
}

function toRuns(word: string): CharRun[] {
  const runs: CharRun[] = [];
  let prev = '';
  let count = 0;
  for (const ch of word) {
    if (ch === prev) {
      count += 1;
    } else {
      if (count > 0) runs.push([prev, count]);
      prev = ch;
      count = 1;
    }
  }
  if (count > 0) runs.push([prev, count]);
  return runs;
}

function compileWord(word: string, endings: Endings | null = null): CompiledWord {
  const runs = toRuns(word);
  let skeleton = '';
  let charLength = 0;
  for (const [ch, count] of runs) {
    skeleton += ch;
    charLength += count;
  }
  return {
    runs,
    skeleton,
    charLength,
    lettersOnly: PURE_LETTERS_RE.test(word),
    endings: endings && PURE_LETTERS_RE.test(word) && charLength >= INFLECT_MIN_CHARS ? endings : null,
    arabic: ARABIC_WORD_RE.test(word),
  };
}

interface BucketTerm { readonly raw: string; readonly endings: Endings | null }

function bucketTerms(entries: readonly WordlistEntry[], endings: Endings | null): BucketTerm[] {
  return entries.map(entry => typeof entry === 'string'
    ? { raw: entry, endings: null }
    : { raw: entry.term, endings: entry.inflect ? endings : null });
}

/**
 * Matches run-lengths so stretched repetitions (3+ of a single letter, or >=N of an N-letter run)
 * are caught while normal double-letter words (e.g. `zoork` vs `zork`) and shorter single-letter
 * words (e.g. `glob` vs `globb`) are NOT falsely blocked.
 */
function runsMatch(inputRuns: readonly CharRun[], termRuns: readonly CharRun[]): boolean {
  if (inputRuns.length !== termRuns.length) return false;
  for (let i = 0; i < termRuns.length; i += 1) {
    if (inputRuns[i][0] !== termRuns[i][0]) return false;
    const termCount = termRuns[i][1];
    const inputCount = inputRuns[i][1];
    if (termCount === 1) {
      if (inputCount !== 1 && inputCount < 3) return false;
    } else if (inputCount < termCount) {
      return false;
    }
  }
  return true;
}

function compileBucket(terms: readonly BucketTerm[], normalize: (text: string) => string): CompiledBucket {
  const singleIndex = new Map<string, CompiledWord[]>();
  const phraseIndex = new Map<string, CompiledPhrase[]>();
  const joinedPhraseIndex = new Map<string, CompiledWord[]>();
  const seen = new Set<string>();
  let maxSpacedChars = 0;
  let termCount = 0;
  const endingKinds = new Set<Endings>();
  let hasArabic = false;

  for (const { raw, endings } of terms) {
    const normalized = normalize(raw.trim());
    const tokens = normalized.match(TOKEN_RE);
    if (!tokens || tokens.length === 0) continue;
    const key = tokens.join(' ');
    if (seen.has(key)) continue;
    seen.add(key);
    termCount += 1;

    if (tokens.length === 1) {
      const compiled = compileWord(tokens[0], endings);
      if (compiled.endings) endingKinds.add(compiled.endings);
      if (compiled.arabic) hasArabic = true;
      const list = singleIndex.get(compiled.skeleton) ?? [];
      list.push(compiled);
      singleIndex.set(compiled.skeleton, list);
      if (compiled.charLength > maxSpacedChars) maxSpacedChars = compiled.charLength;
    } else {
      // In a phrase only the last word takes the marked endings.
      const words = tokens.map((token, index) => compileWord(token, index === tokens.length - 1 ? endings : null));
      const joined = compileWord(tokens.join(''));
      const last = words[words.length - 1];
      if (last.endings) endingKinds.add(last.endings);
      if (words.some(word => word.arabic)) hasArabic = true;
      const firstSkel = words[0].skeleton;
      const list = phraseIndex.get(firstSkel) ?? [];
      list.push({ words, joined });
      phraseIndex.set(firstSkel, list);
      const joinedList = joinedPhraseIndex.get(joined.skeleton) ?? [];
      joinedList.push(joined);
      joinedPhraseIndex.set(joined.skeleton, joinedList);
      if (joined.charLength > maxSpacedChars) maxSpacedChars = joined.charLength;
    }
  }

  return {
    normalize,
    singleIndex,
    phraseIndex,
    joinedPhraseIndex,
    maxSpacedChars: Math.min(maxSpacedChars, 64),
    termCount,
    endings: [...endingKinds],
    hasArabic,
  };
}

/** Whether the written word is this term, as written or with an affix the term allows. */
function wordIsTerm(bucket: CompiledBucket, word: string, runs: readonly CharRun[], term: CompiledWord): boolean {
  if (runsMatch(runs, term.runs)) return true;
  if (term.arabic && bucket.hasArabic) {
    for (const { rest, minTermChars } of withoutArabicPrefix(word)) {
      if (term.charLength >= minTermChars && runsMatch(toRuns(rest), term.runs)) return true;
    }
  }
  if (term.endings) {
    for (const stem of stemsOf(word, term.endings)) {
      if (runsMatch(toRuns(stem), term.runs)) return true;
    }
  }
  return false;
}

/** The skeletons a written word could be indexed under once an allowed affix is removed. */
function affixSkeletons(bucket: CompiledBucket, word: string): { skeleton: string; runs: CharRun[]; rule: AffixRule }[] {
  const found: { skeleton: string; runs: CharRun[]; rule: AffixRule }[] = [];
  const add = (text: string, rule: AffixRule) => {
    const runs = toRuns(text);
    found.push({ skeleton: runs.map(r => r[0]).join(''), runs, rule });
  };
  if (bucket.hasArabic) {
    for (const { rest, minTermChars } of withoutArabicPrefix(word)) add(rest, { arabicPrefix: true, minTermChars });
  }
  for (const endings of bucket.endings) {
    for (const stem of stemsOf(word, endings)) add(stem, { endings });
  }
  return found;
}

function matchesIndex(
  index: Map<string, CompiledWord[]>,
  runs: readonly CharRun[],
  skeleton: string,
  options?: { lettersOnly?: boolean } & AffixRule,
): boolean {
  const candidates = index.get(skeleton);
  if (!candidates) return false;
  for (const candidate of candidates) {
    if (options?.lettersOnly && !candidate.lettersOnly) continue;
    if (options?.endings && candidate.endings !== options.endings) continue;
    if (options?.arabicPrefix && !candidate.arabic) continue;
    if (options?.minTermChars !== undefined && candidate.charLength < options.minTermChars) continue;
    if (runsMatch(runs, candidate.runs)) return true;
  }
  return false;
}

function bucketMatches(bucket: CompiledBucket, rawText: string): boolean {
  if (bucket.termCount === 0 || !rawText) return false;
  const normalized = bucket.normalize(rawText);
  const tokens = normalized.match(TOKEN_RE);
  if (!tokens || tokens.length === 0) return false;

  const tokenRuns = tokens.map(toRuns);
  const tokenSkeletons = tokenRuns.map(runs => runs.map(r => r[0]).join(''));

  // 1. Direct token match (and pure-letter sub-tokens for mixed letter+digit tokens like "flam123")
  for (let i = 0; i < tokens.length; i += 1) {
    const runs = tokenRuns[i];
    const skeleton = tokenSkeletons[i];
    if (matchesIndex(bucket.singleIndex, runs, skeleton)) return true;

    const tok = tokens[i];
    // 1b. The same word behind an Arabic article or conjunction, or with a marked term's ending.
    const affixed = affixSkeletons(bucket, tok);
    for (const variant of affixed) {
      if (matchesIndex(bucket.singleIndex, variant.runs, variant.skeleton, variant.rule)) return true;
    }

    if (HAS_LETTER_RE.test(tok) && HAS_DIGIT_RE.test(tok)) {
      const letterParts = tok.match(LETTER_RUN_RE);
      if (letterParts) {
        for (const part of letterParts) {
          const partRuns = toRuns(part);
          const partSkel = partRuns.map(r => r[0]).join('');
          if (matchesIndex(bucket.singleIndex, partRuns, partSkel, { lettersOnly: true })) {
            return true;
          }
        }
      }
    }

    // 2. Multi-word phrase match starting at token i
    // The first word may be written as is or behind an Arabic prefix; every word is then checked in full.
    const phraseKeys = new Set([skeleton, ...affixed.filter(variant => variant.rule.arabicPrefix).map(variant => variant.skeleton)]);
    for (const key of phraseKeys) {
      const phraseCandidates = bucket.phraseIndex.get(key);
      if (!phraseCandidates) continue;
      for (const phrase of phraseCandidates) {
        const len = phrase.words.length;
        if (i + len > tokens.length) continue;
        let allMatch = true;
        for (let offset = 0; offset < len; offset += 1) {
          if (!wordIsTerm(bucket, tokens[i + offset], tokenRuns[i + offset], phrase.words[offset])) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) return true;
      }
    }
  }

  // 3. Punctuation-obfuscated whitespace chunks (e.g. "f.l.a.m", "fl.am", "f-l-a-m")
  const chunks = normalized.split(/\s+/u);
  for (const chunk of chunks) {
    if (!chunk) continue;
    const chunkTokens = chunk.match(TOKEN_RE);
    if (!chunkTokens || chunkTokens.length < 2) continue;
    const compact = chunk.replace(NON_WORD_RE, '');
    if (!compact) continue;
    const compactRuns = toRuns(compact);
    const compactSkel = compactRuns.map(r => r[0]).join('');
    if (
      matchesIndex(bucket.singleIndex, compactRuns, compactSkel)
      || matchesIndex(bucket.joinedPhraseIndex, compactRuns, compactSkel)
    ) {
      return true;
    }
  }

  // 4. Space-separated single-letter runs (e.g. "f l a m", "this is a f l a m", "f * l * aaa * m")
  if (bucket.maxSpacedChars >= 3) {
    let idx = 0;
    while (idx < tokens.length) {
      if (tokenRuns[idx].length !== 1) {
        idx += 1;
        continue;
      }
      const spanStart = idx;
      while (idx < tokens.length && tokenRuns[idx].length === 1) {
        idx += 1;
      }
      const spanEnd = idx;
      if (spanEnd - spanStart < 2) continue;

      for (let start = spanStart; start < spanEnd - 1; start += 1) {
        let joined = tokens[start];
        const limit = Math.min(spanEnd, start + 64);
        for (let end = start + 1; end < limit; end += 1) {
          joined += tokens[end];
          const joinedRuns = toRuns(joined);
          if (joinedRuns.length > bucket.maxSpacedChars) break;
          let totalChars = 0;
          for (const [, count] of joinedRuns) totalChars += count;
          if (totalChars < 3) continue;
          const joinedSkel = joinedRuns.map(r => r[0]).join('');
          if (
            matchesIndex(bucket.singleIndex, joinedRuns, joinedSkel, { minTermChars: 3 })
            || matchesIndex(bucket.joinedPhraseIndex, joinedRuns, joinedSkel, { minTermChars: 3 })
          ) {
            return true;
          }
        }
      }
    }
  }

  return false;
}

function countNormalizedTerms(terms: readonly WordlistEntry[], normalize: (text: string) => string): number {
  const seen = new Set<string>();
  for (const entry of terms) {
    const raw = typeof entry === 'string' ? entry : entry.term;
    const tokens = normalize(raw.trim()).match(TOKEN_RE);
    if (tokens && tokens.length > 0) seen.add(tokens.join(' '));
  }
  return seen.size;
}

export function createContentWordlistFilter(config: WordlistConfigInput = {}): ContentWordlistFilter {
  const enTerms = config.en ?? [];
  const arTerms = config.ar ?? [];
  const trTerms = config.tr ?? [];

  const enCount = countNormalizedTerms(enTerms, normalizeStandardText);
  const arCount = countNormalizedTerms(arTerms, normalizeStandardText);
  const trCount = countNormalizedTerms(trTerms, normalizeTurkishText);

  const standardBucket = compileBucket([...bucketTerms(enTerms, 'en'), ...bucketTerms(arTerms, null)], normalizeStandardText);
  const turkishBucket = compileBucket(bucketTerms(trTerms, 'tr'), normalizeTurkishText);

  const stats: ContentWordlistStats = {
    en: enCount,
    ar: arCount,
    tr: trCount,
    total: enCount + arCount + trCount,
  };

  return {
    stats,
    isBlocked(text: string): boolean {
      if (!text || stats.total === 0) return false;
      return bucketMatches(standardBucket, text) || bucketMatches(turkishBucket, text);
    },
  };
}

export function loadContentWordlistFromFile(filePath: string): ContentWordlistFilter {
  const resolved = path.resolve(filePath);
  let raw: string;
  try {
    raw = fs.readFileSync(resolved, 'utf8');
  } catch {
    throw new ContentWordlistConfigError(
      resolved,
      `Unable to read content wordlist configuration at ${resolved}`,
    );
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    throw new ContentWordlistConfigError(
      resolved,
      `Invalid JSON syntax in content wordlist configuration at ${resolved}`,
    );
  }
  const validated = ContentWordlistFileSchema.safeParse(parsedJson);
  if (!validated.success) {
    const issuePaths = validated.error.issues.map(i => i.path.join('.') || '(root)').join(', ');
    throw new ContentWordlistConfigError(
      resolved,
      `Invalid content wordlist configuration schema at ${resolved}: ${issuePaths}`,
    );
  }
  return createContentWordlistFilter(validated.data as WordlistConfigInput);
}

/**
 * Loads the wordlist named by `CONTENT_WORDLIST_PATH` at startup.
 *
 * - Variable unset: the filter is off; a warning says so.
 * - Variable set, production: a missing, unreadable or malformed file stops startup with the reason.
 * - Variable set, elsewhere (local, test): the same problems are logged as warnings and the filter is off.
 */
export function loadContentWordlistFromEnv(
  configuredPath: string | undefined,
  log: WordlistLogger,
  options: { production?: boolean } = {},
): ContentWordlistFilter {
  const production = options.production ?? process.env.NODE_ENV === 'production';
  const trimmed = configuredPath?.trim();
  if (!trimmed) {
    log.warn(
      { event: 'content_wordlist_disabled', reason: 'env_not_configured', envVar: 'CONTENT_WORDLIST_PATH' },
      'Content wordlist filter disabled: CONTENT_WORDLIST_PATH is not configured',
    );
    return createContentWordlistFilter();
  }

  const resolved = path.resolve(trimmed);
  let filter: ContentWordlistFilter;
  const missing = !fs.existsSync(resolved);
  try {
    if (missing) throw new ContentWordlistConfigError(resolved, `Content wordlist file not found at ${resolved}`);
    filter = loadContentWordlistFromFile(resolved);
  } catch (error) {
    if (!(error instanceof ContentWordlistConfigError)) throw error;
    if (production) {
      throw new ContentWordlistConfigError(
        resolved,
        `${error.message}. CONTENT_WORDLIST_PATH is set, so the server will not start without a valid wordlist file; fix the file or the variable.`,
      );
    }
    log.warn(
      missing
        ? { event: 'content_wordlist_missing', reason: 'file_not_found', path: resolved }
        : { event: 'content_wordlist_invalid', reason: error.message, path: resolved },
      'Content wordlist file is missing or invalid; content wordlist filter is off (in production this stops startup)',
    );
    return createContentWordlistFilter();
  }

  if (filter.stats.total === 0) {
    log.warn(
      { event: 'content_wordlist_empty', reason: 'no_terms', path: resolved },
      'Content wordlist file contains no usable terms; content wordlist filter is effectively disabled',
    );
    return filter;
  }

  log.info(
    { event: 'content_wordlist_loaded', path: resolved, counts: filter.stats },
    'Content wordlist loaded',
  );
  return filter;
}

/**
 * Refuses the request when `text` is blocked. Pass the stored value as `unchangedFrom` on edits:
 * text the request leaves as it was is not checked again, so older content never blocks other edits.
 *
 * To filter another public text field, add its name to `contentWordlistFields` in shared/moderation.ts
 * and call this where the route has validated the text, before anything is written.
 */
export function rejectIfWordlistBlocked(
  ctx: Pick<AppContext, 'contentWordlist' | 'sendError'>,
  res: express.Response,
  field: ContentWordlistField,
  text: string | undefined | null,
  unchangedFrom?: string | null,
): boolean {
  if (!text || (unchangedFrom != null && text.trim() === unchangedFrom.trim())) return false;
  if (!ctx.contentWordlist?.isBlocked(text)) return false;
  ctx.sendError(
    res,
    422,
    CONTENT_WORDLIST_BLOCKED_CODE,
    'Content contains prohibited language',
    { field },
  );
  return true;
}
