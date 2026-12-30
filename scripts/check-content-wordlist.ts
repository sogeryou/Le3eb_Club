/**
 * Checks a content wordlist file before it is deployed. The file is never part of this repository.
 *
 *   pnpm exec tsx scripts/check-content-wordlist.ts /path/to/wordlist.json
 *
 * The three language lists apply together to every text, so a term of one language can block an
 * everyday word of another. This reports:
 *   - REJECT: a term that matches an everyday word of one of the other two languages. Exit code 1.
 *   - REVIEW: any other term of two or three letters. Listed for a human decision; add --strict to fail on these too.
 * Output names terms, so run it where the file itself may be read. Nothing is written anywhere.
 */
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  ContentWordlistFileSchema, createContentWordlistFilter, type WordlistConfigInput, type WordlistEntry,
} from '../backend/domain/contentWordlist.js';
import { COMMON_WORDS } from './content-wordlist-common-words.js';

const LANGUAGES = ['en', 'ar', 'tr'] as const;
type Language = typeof LANGUAGES[number];

export interface WordlistFinding {
  level: 'REJECT' | 'REVIEW';
  language: Language;
  term: string;
  /** Everyday words of other languages this term blocks, as `language:word`. */
  blocks: string[];
}

const words = (language: Language) => COMMON_WORDS[language].split(/\s+/).filter(Boolean);
const termOf = (entry: WordlistEntry) => typeof entry === 'string' ? entry : entry.term;
const letterCount = (term: string) => [...term.normalize('NFKC')].filter(char => /[\p{L}\p{N}]/u.test(char)).length;

export function checkContentWordlist(config: WordlistConfigInput): WordlistFinding[] {
  const findings: WordlistFinding[] = [];
  for (const language of LANGUAGES) {
    for (const entry of config[language] ?? []) {
      const term = termOf(entry).trim();
      if (!term) continue;
      // The term alone, matched exactly as the server would match it (normalisation, prefixes, marked endings).
      const filter = createContentWordlistFilter({ [language]: [entry] });
      const blocks = LANGUAGES.filter(other => other !== language)
        .flatMap(other => words(other).filter(word => filter.isBlocked(word)).map(word => `${other}:${word}`));
      const length = letterCount(term);
      if (blocks.length) findings.push({ level: 'REJECT', language, term, blocks: [...new Set(blocks)] });
      else if (length >= 2 && length <= 3) findings.push({ level: 'REVIEW', language, term, blocks: [] });
    }
  }
  return findings;
}

function main(argv: string[]) {
  const strict = argv.includes('--strict');
  const file = argv.find(arg => !arg.startsWith('--'));
  if (!file) {
    console.error('Usage: tsx scripts/check-content-wordlist.ts <wordlist.json> [--strict]');
    return 2;
  }
  let parsed;
  try {
    parsed = ContentWordlistFileSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  } catch (error) {
    console.error(`Cannot read ${file} as JSON: ${error instanceof Error ? error.message.split('\n')[0] : 'unknown error'}`);
    return 2;
  }
  if (!parsed.success) {
    console.error(`Invalid wordlist file: ${parsed.error.issues.map(issue => issue.path.join('.') || '(root)').join(', ')}`);
    return 2;
  }
  const findings = checkContentWordlist(parsed.data as WordlistConfigInput);
  const rejected = findings.filter(finding => finding.level === 'REJECT');
  const review = findings.filter(finding => finding.level === 'REVIEW');
  for (const finding of rejected) {
    console.log(`REJECT ${finding.language} "${finding.term}" blocks everyday words: ${finding.blocks.join(', ')}`);
  }
  for (const finding of review) {
    console.log(`REVIEW ${finding.language} "${finding.term}" has two or three letters; confirm it is not an everyday word elsewhere`);
  }
  const total = LANGUAGES.reduce((sum, language) => sum + parsed.data[language].length, 0);
  console.log(`Checked ${total} terms: ${rejected.length} to remove, ${review.length} short terms to review.`);
  return rejected.length || (strict && review.length) ? 1 : 0;
}

const invoked = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (invoked) process.exitCode = main(process.argv.slice(2));
