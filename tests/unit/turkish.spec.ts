import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { messages, LOCALE_LABELS } from '../../client/i18n/messages';

describe('Turkish web locale', () => {
  it('explicitly covers exactly the English message keys without English inheritance', () => {
    const source = readFileSync('client/i18n/messages.ts', 'utf8');
    const tr = source.split('const tr: MessageDict = {')[1].split('\n};')[0];
    expect(tr).not.toContain('...en');
    expect(Object.keys(messages.tr).sort()).toEqual(Object.keys(messages.en).sort());
    expect(messages.tr['home.search']).toBe('Ara');
    expect(messages.tr['settings.editProfile']).toBe('Profili Düzenle');
    expect(LOCALE_LABELS.tr).toBe('Türkçe');
  });
});
