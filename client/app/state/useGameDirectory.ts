


import { useMemo } from 'react';
import { Category, Game } from '@shared/types';







/** Game directory lists: sorted, favorites and A–Z groups for the selected category and search. */
export function useGameDirectory({ GAMES, favorites, searchQuery, selectedCategory }: {
  GAMES: Game[];
  favorites: string[];
  searchQuery: string;
  selectedCategory: Category;
}) {
  const allSortedGames = useMemo(() => {
    return [...GAMES].sort((a, b) => a.name.localeCompare(b.name));
  }, [GAMES]);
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
      (searchQuery === '' || g.name.toLowerCase().includes(searchQuery.toLowerCase()))
    ).forEach(game => {
      const letter = game.name.charAt(0).toUpperCase();
      if (!groups[letter]) groups[letter] = [];
      groups[letter].push(game);
    });
    return Object.keys(groups).sort().reduce((acc, key) => {
      acc[key] = groups[key].sort((a, b) => a.name.localeCompare(b.name));
      return acc;
    }, {} as { [key: string]: Game[] });
  }, [selectedCategory, searchQuery]);

  return {
    allSortedGames,
    alphabet,
    favoritedGames,
    groupedGames,
  };
}
