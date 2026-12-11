import { useSourceCopy } from '../i18n/sourceCopy';

/** Translate source copy without adding DOM wrappers or changing source geometry. */
export function SourceLabel({ text }: { text: string }) {
  const copy = useSourceCopy();
  return copy(text);
}
