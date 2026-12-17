import { useState } from 'react';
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
  return <div className="pt-2.5">
    <input type="search" value={query} onChange={event => setQuery(event.target.value)}
      className="block min-h-11 w-full min-w-0 rounded-xl bg-white/5 px-3.5 text-[15px] text-white placeholder:text-gray-500"
      aria-label={t('apply.searchGamesPlaceholder')} placeholder={t('apply.searchGamesPlaceholder')} />
    {!Object.keys(groups).length && <p className="py-14 text-center text-base font-bold text-white">{t('search.noResultsForQuery', { query })}</p>}
    {/* The end gutter (28px from the screen edge) is reserved for the A–Z index. */}
    <div className="-me-4 pb-6 pe-7">
      {Object.entries(groups).map(([letter, rows]) => (
        <section key={letter} id={'letter-' + letter} className="scroll-mt-28">
          <h3 className="pb-1.5 pt-[18px] text-[13px] font-semibold text-gray-400">{letter}</h3>
          <div className="grid grid-cols-3 gap-2.5">
            {rows.map(game => <GameGridItem key={game.id} game={game} onClick={() => onSelect(game)}
              addedLabel={added?.includes(game.id) ? { en: 'Added', ar: 'مضاف', tr: 'Eklendi' }[locale] : undefined}
              isFavorite={favorites.includes(game.id)}
              onToggleFavorite={onFavorite && (event => onFavorite(game.id, event))} />)}
          </div>
        </section>
      ))}
    </div>
    <GameAlphabetIndex letters={Object.keys(groups)} label={copy('Game alphabet index', 'فهرس الألعاب حسب الحرف')}
      onSelect={letter => document.getElementById('letter-' + letter)?.scrollIntoView({ block: 'start', behavior: 'instant' })} />
  </div>;
}
