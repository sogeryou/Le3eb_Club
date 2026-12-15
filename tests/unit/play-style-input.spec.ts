import { describe, expect, it } from 'vitest';
import { clampPlayStyle, playStyleLabel } from '../../client/original/playStyleInput';
import { cleanPlayStyle, playStyleLength, playStyleLimit } from '../../shared/personalProfile';

const family = '👨‍👩‍👧‍👦'; // one visible emoji, seven code points
const codePoints = (value: string) => Array.from(value).length;

describe('play style input limit', () => {
  it('keeps the first 20 letters of a longer text', () => {
    expect(clampPlayStyle('Calm shot-caller who never tilts')).toBe('Calm shot-caller who');
  });

  it('counts Arabic letters one by one', () => {
    const typed = 'لاعب هادئ يحب اللعب الجماعي ولا يغضب';
    expect(clampPlayStyle(typed)).toBe(Array.from(typed).slice(0, 20).join(''));
  });

  it('counts a simple emoji as one character, the way the server does', () => {
    expect(clampPlayStyle('🎮'.repeat(15))).toBe('🎮'.repeat(15));
    expect(clampPlayStyle('🎮'.repeat(25))).toBe('🎮'.repeat(20));
    expect(clampPlayStyle('abcdefghijklmnopqrs🔥')).toBe('abcdefghijklmnopqrs🔥');
  });

  it('drops a combined emoji whole instead of cutting it in the middle', () => {
    expect(clampPlayStyle(family.repeat(3))).toBe(family.repeat(2));
    expect(clampPlayStyle('abcdefghijklmnopqrs🇹🇷')).toBe('abcdefghijklmnopqrs');
    expect(clampPlayStyle('abcdefghijklmnopq👍🏽')).toBe('abcdefghijklmnopq👍🏽');
    expect(clampPlayStyle('abcdefghijklmnopqrs👍🏽')).toBe('abcdefghijklmnopqrs');
  });

  it('never returns more code points than the server accepts', () => {
    for (const typed of [family.repeat(5), '🇹🇷'.repeat(30), 'é'.repeat(30), 'a'.repeat(19) + family]) {
      expect(codePoints(clampPlayStyle(typed))).toBeLessThanOrEqual(20);
    }
  });

  it('leaves short text untouched', () => {
    expect(clampPlayStyle('')).toBe('');
    expect(clampPlayStyle('Chill 😄')).toBe('Chill 😄');
  });

  it('lets through only what the server will save', () => {
    // क़ is one code point as typed and two once the server has normalised it.
    const typed = ['\u0958'.repeat(20), family.repeat(4) + 'é'.repeat(9), 'e\u0301'.repeat(25), ' Rush   B ' + '🎮'.repeat(30), '1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣'];
    for (const text of typed) {
      expect(playStyleLength(cleanPlayStyle(clampPlayStyle(text))), text).toBeLessThanOrEqual(playStyleLimit);
    }
    expect(clampPlayStyle('\u0958'.repeat(20))).toBe('\u0958'.repeat(10));
  });
});

describe('a saved play style on a profile', () => {
  it('translates the four old preset values', () => {
    expect(playStyleLabel('Aggressive', 'ar')).toBe('هجومي');
    expect(playStyleLabel('Team-player', 'tr')).toBe('Takım oyuncusu');
    expect(playStyleLabel('Carry', 'en')).toBe('Carry');
  });

  it('shows typed text as written, even when it matches another option', () => {
    for (const text of ['Top', 'Support', 'Legend', 'Rush B 🔥', 'هادئ']) {
      expect(playStyleLabel(text, 'ar')).toBe(text);
      expect(playStyleLabel(text, 'tr')).toBe(text);
    }
  });
});
