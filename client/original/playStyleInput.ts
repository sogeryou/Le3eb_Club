import { gameLabel } from '@shared/gameOptions';
import { playStyleLength, playStyleLimit } from '@shared/personalProfile';
import type { Locale } from '../i18n/locale';

/** The server accepts a play style of up to this many characters, counted as code points. */
export { playStyleLimit };

// The server counts after normalising to NFC, which turns a few letters into two code points.
// Text is measured both as typed and as normalised, and the longer of the two has to fit.
const size = (text: string) => Math.max(playStyleLength(text), playStyleLength(text.normalize('NFC')));

const visibleCharacters = typeof Intl !== 'undefined' && 'Segmenter' in Intl
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;

/**
 * Cuts typed text to what the server accepts. The count is in code points, like the server's,
 * and the cut never lands inside one visible character: an emoji made of several code points
 * (a family, a flag, a skin tone) is kept whole or dropped whole.
 */
export function clampPlayStyle(value: string, limit = playStyleLimit) {
  if (size(value) <= limit) return value;
  const characters = visibleCharacters
    ? Array.from(visibleCharacters.segment(value), part => part.segment)
    : Array.from(value);
  let kept = '';
  let used = 0;
  for (const character of characters) {
    const length = size(character);
    if (used + length > limit) break;
    kept += character;
    used += length;
  }
  return kept;
}

// The four play styles that were a fixed choice before the field became free text.
const presetStyles = new Set(['Aggressive', 'Steady', 'Team-player', 'Carry']);

/**
 * A saved play style as a reader sees it. The old preset values are translated; anything a
 * player typed is shown as written, even when it happens to match another option's name.
 */
export function playStyleLabel(style: string, locale: Locale) {
  return presetStyles.has(style) ? gameLabel(style, locale) : style;
}
