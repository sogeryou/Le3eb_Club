/** The server accepts a play style of up to this many characters, counted as code points. */
export const playStyleLimit = 20;

const visibleCharacters = typeof Intl !== 'undefined' && 'Segmenter' in Intl
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;

/**
 * Cuts typed text to what the server accepts. The count is in code points, like the server's,
 * and the cut never lands inside one visible character: an emoji made of several code points
 * (a family, a flag, a skin tone) is kept whole or dropped whole.
 */
export function clampPlayStyle(value: string, limit = playStyleLimit) {
  if (Array.from(value).length <= limit) return value;
  const characters = visibleCharacters
    ? Array.from(visibleCharacters.segment(value), part => part.segment)
    : Array.from(value);
  let kept = '';
  let used = 0;
  for (const character of characters) {
    const size = Array.from(character).length;
    if (used + size > limit) break;
    kept += character;
    used += size;
  }
  return kept;
}
