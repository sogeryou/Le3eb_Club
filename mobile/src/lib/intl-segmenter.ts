/**
 * Hermes has no Intl.Segmenter, and shared/registration.ts creates one when it loads, which stopped
 * the sign-in screen from opening on a device. This installs a grapheme-only stand-in when the
 * engine has none: a base character with its combining marks, joined across zero-width joiners.
 * It only feeds the nickname pre-check; the server validates the nickname again with the real one.
 */
type Segment = { segment: string; index: number; input: string };
export class GraphemeSegmenter {
  segment(input: string): Segment[] {
    let index = 0;
    return (input.match(/\P{M}\p{M}*(?:\u200D\P{M}\p{M}*)*|\p{M}+/gsu) ?? []).map(segment => {
      const entry = { segment, index, input };
      index += segment.length;
      return entry;
    });
  }
}
export function installSegmenter(intl: object = Intl) {
  if (!('Segmenter' in intl)) Object.defineProperty(intl, 'Segmenter', { value: GraphemeSegmenter, configurable: true, writable: true });
}
installSegmenter();
