import { describe, expect, it } from 'vitest';
import { checkContentWordlist } from '../../scripts/check-content-wordlist.js';

// Made-up placeholder terms plus everyday words only (this repository is public).
describe('check-content-wordlist', () => {
  it('rejects a term that is an everyday word in another language', () => {
    const findings = checkContentWordlist({ en: ['zorkblat'], ar: [], tr: ['game', 'win'] });
    expect(findings).toEqual([
      { level: 'REJECT', language: 'tr', term: 'game', blocks: ['en:game'] },
      { level: 'REJECT', language: 'tr', term: 'win', blocks: ['en:win'] },
    ]);
  });

  it('sees collisions through normalisation and marked endings', () => {
    expect(checkContentWordlist({ tr: ['GAME'] })[0]).toMatchObject({ level: 'REJECT', blocks: ['en:game'] });
    // A marked term also matches its plural, so it collides with the other language's plural-looking word.
    expect(checkContentWordlist({ en: [{ term: 'yedi', inflect: true }] })[0]).toMatchObject({ level: 'REJECT', blocks: ['tr:yedi'] });
    expect(checkContentWordlist({ en: ['evet'] })[0]).toMatchObject({ level: 'REJECT', blocks: ['tr:evet'] });
  });

  it('lists other two- and three-letter terms for review and passes longer ones', () => {
    expect(checkContentWordlist({ en: ['zq', 'zqx', 'zqxv'], ar: ['ظغض'], tr: ['zqğ'] })).toEqual([
      { level: 'REVIEW', language: 'en', term: 'zq', blocks: [] },
      { level: 'REVIEW', language: 'en', term: 'zqx', blocks: [] },
      { level: 'REVIEW', language: 'ar', term: 'ظغض', blocks: [] },
      { level: 'REVIEW', language: 'tr', term: 'zqğ', blocks: [] },
    ]);
  });

  it('does not flag a word for being common in its own language', () => {
    expect(checkContentWordlist({ en: ['game'] })).toEqual([]);
  });
});
