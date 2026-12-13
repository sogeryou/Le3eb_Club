import type { Game } from '@shared/types';
import { intlLocale } from '../i18n/format';

export function searchKey(text: string, locale = 'en') {
  return text.toLocaleLowerCase(intlLocale(locale)).normalize('NFKD').replace(/\p{M}/gu, '');
}

export function matchesGame(game: Game, query: string, locale: string) {
  const words = searchKey(query, locale).trim().split(/\s+/).filter(Boolean);
  const title = searchKey(game.name + ' ' + game.id, locale);
  return words.every(word => title.includes(word));
}
