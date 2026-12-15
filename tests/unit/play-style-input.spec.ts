import { describe, expect, it } from 'vitest';
import { clampPlayStyle } from '../../client/original/playStyleInput';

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
});
