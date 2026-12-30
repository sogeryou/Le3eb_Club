import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import { z } from 'zod';
import { CONTENT_WORDLIST_BLOCKED_CODE, type ContentWordlistField } from '../../shared/moderation.js';
import type { AppContext } from '../app/context.js';

export type WordlistLanguage = 'en' | 'ar' | 'tr';

export interface WordlistConfigInput {
  en?: readonly string[];
  ar?: readonly string[];
  tr?: readonly string[];
}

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

const ContentWordlistFileSchema = z.object({
  version: z.number().int().positive().optional(),
  updatedAt: z.string().optional(),
  notes: z.string().optional(),
  reviewed: z.boolean().optional(),
  en: z.array(z.string()).default([]),
  ar: z.array(z.string()).default([]),
  tr: z.array(z.string()).default([]),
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
}

interface CompiledPhrase {
  readonly words: readonly CompiledWord[];
  readonly joined: CompiledWord;
}

interface CompiledBucket {
  readonly normalize: (text: string) => string;
  readonly singleIndex: Map<string, CompiledWord[]>;
  readonly phraseIndex: Map<string, CompiledPhrase[]>;
  readonly joinedPhraseIndex: Map<string, CompiledWord[]>;
  readonly maxSpacedChars: number;
  readonly termCount: number;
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

function compileWord(word: string): CompiledWord {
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
  };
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

function compileBucket(terms: readonly string[], normalize: (text: string) => string): CompiledBucket {
  const singleIndex = new Map<string, CompiledWord[]>();
  const phraseIndex = new Map<string, CompiledPhrase[]>();
  const joinedPhraseIndex = new Map<string, CompiledWord[]>();
  const seen = new Set<string>();
  let maxSpacedChars = 0;
  let termCount = 0;

  for (const raw of terms) {
    const normalized = normalize(raw.trim());
    const tokens = normalized.match(TOKEN_RE);
    if (!tokens || tokens.length === 0) continue;
    const key = tokens.join(' ');
    if (seen.has(key)) continue;
    seen.add(key);
    termCount += 1;

    if (tokens.length === 1) {
      const compiled = compileWord(tokens[0]);
      const list = singleIndex.get(compiled.skeleton) ?? [];
      list.push(compiled);
      singleIndex.set(compiled.skeleton, list);
      if (compiled.charLength > maxSpacedChars) maxSpacedChars = compiled.charLength;
    } else {
      const words = tokens.map(compileWord);
      const joined = compileWord(tokens.join(''));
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
  };
}

function matchesIndex(
  index: Map<string, CompiledWord[]>,
  runs: readonly CharRun[],
  skeleton: string,
  options?: { lettersOnly?: boolean; minTermChars?: number },
): boolean {
  const candidates = index.get(skeleton);
  if (!candidates) return false;
  for (const candidate of candidates) {
    if (options?.lettersOnly && !candidate.lettersOnly) continue;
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
    const phraseCandidates = bucket.phraseIndex.get(skeleton);
    if (phraseCandidates) {
      for (const phrase of phraseCandidates) {
        const len = phrase.words.length;
        if (i + len > tokens.length) continue;
        let allMatch = true;
        for (let offset = 0; offset < len; offset += 1) {
          const targetWord = phrase.words[offset];
          if (
            tokenSkeletons[i + offset] !== targetWord.skeleton
            || !runsMatch(tokenRuns[i + offset], targetWord.runs)
          ) {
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

function countNormalizedTerms(terms: readonly string[], normalize: (text: string) => string): number {
  const seen = new Set<string>();
  for (const raw of terms) {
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

  const standardBucket = compileBucket([...enTerms, ...arTerms], normalizeStandardText);
  const turkishBucket = compileBucket(trTerms, normalizeTurkishText);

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
  return createContentWordlistFilter(validated.data);
}

export function loadContentWordlistFromEnv(
  configuredPath: string | undefined,
  log: WordlistLogger,
): ContentWordlistFilter {
  const trimmed = configuredPath?.trim();
  if (!trimmed) {
    log.warn(
      { event: 'content_wordlist_disabled', reason: 'env_not_configured', envVar: 'CONTENT_WORDLIST_PATH' },
      'Content wordlist filter disabled: CONTENT_WORDLIST_PATH is not configured',
    );
    return createContentWordlistFilter();
  }

  const resolved = path.resolve(trimmed);
  if (!fs.existsSync(resolved)) {
    log.warn(
      { event: 'content_wordlist_missing', reason: 'file_not_found', path: resolved },
      'Content wordlist file not found; content wordlist filter running with empty list',
    );
    return createContentWordlistFilter();
  }

  const filter = loadContentWordlistFromFile(resolved);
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

export function rejectIfWordlistBlocked(
  ctx: Pick<AppContext, 'contentWordlist' | 'sendError'>,
  res: express.Response,
  field: ContentWordlistField,
  text: string | undefined,
): boolean {
  if (!text || !ctx.contentWordlist?.isBlocked(text)) return false;
  ctx.sendError(
    res,
    422,
    CONTENT_WORDLIST_BLOCKED_CODE,
    'Content contains prohibited language',
    { field },
  );
  return true;
}
