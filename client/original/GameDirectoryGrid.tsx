import { useState } from 'react';
import { Search } from 'lucide-react';
import type { Game } from '@shared/types';
import { useGameDirectory } from '../app/state/useGameDirectory';
import { useI18n } from '../i18n/I18nProvider';
import { useSourceCopy } from '../i18n/sourceCopy';
import { GameAlphabetIndex } from '../components/GameAlphabetIndex';
import { GameGridItem } from './companionCards';

export function GameDirectoryGrid({ games, added, favorites = [], onFavorite, onSelect }: {
  games: Game[];
  added?: string[];
  favorites?: string[];
  onFavorite?: (id: string, event: React.MouseEvent) => void;
  onSelect: (game: Game) => void;
}) {
  const [query, setQuery] = useState('');
  const { t, locale } = useI18n();
  const copy = useSourceCopy();
  const { groupedGames } = useGameDirectory({ GAMES: games, favorites, searchQuery: query.trim(), selectedCategory: 'GAMES', locale });
  const groups = groupedGames ?? {};
  return <div className="space-y-6 pe-7 pt-4">
    <label className="flex items-center gap-2 rounded-xl bg-white/5 px-3 text-gray-400">
      <Search className="size-4" aria-hidden />
      <input type="search" value={query} onChange={event => setQuery(event.target.value)}
        className="min-h-11 min-w-0 flex-1 bg-transparent text-sm text-white"
        aria-label={t('apply.searchGamesPlaceholder')} placeholder={t('apply.searchGamesPlaceholder')} />
    </label>
    {!Object.keys(groups).length && <p className="py-12 text-center text-gray-400">{t('search.noResultsForQuery', { query })}</p>}
    {Object.entries(groups).map(([letter, rows]) => (
      <section key={letter} id={'letter-' + letter} className="scroll-mt-36 space-y-4">
        <h3 className="border-b border-white/5 pb-2 text-xl font-bold text-purple-400">{letter}</h3>
        <div className="grid grid-cols-3 gap-4">
          {rows.map(game => <GameGridItem key={game.id} game={game} onClick={() => onSelect(game)}
            addedLabel={added?.includes(game.id) ? { en: 'Added', ar: 'مضاف', tr: 'Eklendi' }[locale] : undefined}
            isFavorite={favorites.includes(game.id)}
            onToggleFavorite={onFavorite && (event => onFavorite(game.id, event))} />)}
        </div>
      </section>
    ))}
    <GameAlphabetIndex letters={Object.keys(groups)} label={copy('Game alphabet index', 'فهرس الألعاب حسب الحرف')}
      onSelect={letter => document.getElementById('letter-' + letter)?.scrollIntoView({ block: 'start', behavior: 'instant' })} />
  </div>;
}
