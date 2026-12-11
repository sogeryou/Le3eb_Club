


import { useMemo } from 'react';
import { Category, Game } from '@shared/types';
import { intlLocale } from '../../i18n/format';
import type { Locale } from '../../i18n/locale';

/** Game directory lists: sorted, favorites and A–Z groups for the selected category and search. */
export function useGameDirectory({ GAMES, favorites, searchQuery, selectedCategory, locale }: {
  GAMES: Game[];
  favorites: string[];
  searchQuery: string;
  selectedCategory: Category;
  locale: Locale;
}) {
  const allSortedGames = useMemo(() => {
    return [...GAMES].sort((a, b) => a.name.localeCompare(b.name, intlLocale(locale)));
  }, [GAMES, locale]);
  // Filter EPals for the Chilling tab
  const favoritedGames = useMemo(() => {
    return allSortedGames.filter(g => favorites.includes(g.id));
  }, [allSortedGames, favorites]);
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const groupedGames = useMemo<{ [key: string]: Game[] } | null>(() => {
    if (selectedCategory !== 'GAMES') return null;
    const groups: { [key: string]: Game[] } = {};
    GAMES.filter(g => 
      g.category === 'GAMES' && 
      (searchQuery === '' || g.name.toLocaleLowerCase(intlLocale(locale)).includes(searchQuery.toLocaleLowerCase(intlLocale(locale))))
    ).forEach(game => {
      const letter = game.name.charAt(0).toLocaleUpperCase(intlLocale(locale));
      if (!groups[letter]) groups[letter] = [];
      groups[letter].push(game);
    });
    return Object.keys(groups).sort().reduce((acc, key) => {
      acc[key] = groups[key].sort((a, b) => a.name.localeCompare(b.name, intlLocale(locale)));
      return acc;
    }, {} as { [key: string]: Game[] });
  }, [selectedCategory, searchQuery, locale, GAMES]);

  return {
    allSortedGames,
    alphabet,
    favoritedGames,
    groupedGames,
  };
}
