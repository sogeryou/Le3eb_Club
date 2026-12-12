import { intlLocale } from '../../i18n/format';
import { useI18n } from '../../i18n/I18nProvider';
import { SourceLabel } from '../SourceLabel';
import { useSourceCopy } from '../../i18n/sourceCopy';











import { GameAlphabetIndex } from '../../components/GameAlphabetIndex';






import React from 'react';
import { Search, Star, ArrowLeft } from 'lucide-react';
import { motion } from 'motion/react';
import { Category, Game } from '@shared/types';




import { GameGridItem } from '../companionCards';


import { usePresentation } from '../presentationModel';

export function CategoryServicesPage() {
 const { locale: displayLocale, t: translate } = useI18n();
  const localizeStatic = useSourceCopy();
  const {
    backLabel,
    selectedCategory,
    setSelectedCategory,
    searchQuery,
    favorites,
    navigateTo,
    handleBack,
    toggleFavorite,
    groupedGames,
    GAMES,
  } = usePresentation();
  return (
            <motion.div
              key="category_services"
              className="min-h-screen pb-20"
            >
              {/* Header */}
              <div className="sticky top-0 z-50 bg-[#0f071a]/80 backdrop-blur-md border-b border-white/5">
                <div className="px-6 py-4 flex items-center gap-4">
                  <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/10 rounded-full transition-colors">
                    <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
                  </button>
                  <h2 className="text-lg font-bold">{translate('category.servicesTitle')}</h2>
                </div>

                <div className="flex px-6 border-b border-white/5">
                  {[
                    { id: 'FAVOURITE', label: 'Favorite' },
                    { id: 'GAMES', label: 'Games' },
                    { id: 'CHILLING', label: 'Chilling' }
                  ].map(tab => (
                    <button
                      key={`category-service-tab-${tab.id}`}
                      onClick={() => setSelectedCategory(tab.id as Category)}
                      className={`flex-1 py-3 text-sm font-bold transition-all relative ${
                        selectedCategory === tab.id ? 'text-purple-400' : 'text-gray-500'
                      }`}
                    >
                      <SourceLabel text={tab.label} />
                      {selectedCategory === tab.id && (
                        <motion.div
                          layoutId="activeCategoryTab"
                          className="absolute bottom-0 left-0 right-0 h-0.5 bg-purple-500"
                        />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="px-6 space-y-6">
                {selectedCategory === 'GAMES' && groupedGames ? (
                <div className="space-y-8 pe-7 pt-4">
                  {Object.keys(groupedGames).length > 0 ? (
                    Object.entries(groupedGames as { [key: string]: Game[] }).map(([letter, games]) => (
                      <div key={`category-letter-section-${letter}`} id={`letter-${letter}`} className="scroll-mt-36 space-y-4">
                        <h3 className="text-xl font-bold text-purple-400 border-b border-white/5 pb-2">{letter}</h3>
                        <div className="grid grid-cols-3 gap-4">
                          {games.map(game => (
                            <GameGridItem
                              key={`category-game-${game.id}`}
                              game={game}
                              isFavorite={favorites.includes(game.id)}
                              onToggleFavorite={(e) => toggleFavorite(game.id, e)}
                              onClick={() => navigateTo('GAME_DETAIL', game)}
                            />
                          ))}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="flex flex-col items-center justify-center py-20 text-gray-500 gap-4">
                      <Search className="w-12 h-12 opacity-20" />
                      <p className="font-bold"><SourceLabel text={"No games found for \""} />{searchQuery}"</p>
                    </div>
                  )}

                  <GameAlphabetIndex
                    letters={Object.keys(groupedGames)}
                    label={localizeStatic("Game alphabet index", "فهرس الألعاب حسب الحرف")}
                    onSelect={letter => document.getElementById(`letter-${letter}`)?.scrollIntoView({ block: 'start', behavior: 'instant' })}
                  />
                </div>
              ) : (
                <div className="space-y-6 pt-4">
                  {(() => {
                    const filtered = (selectedCategory === 'FAVOURITE'
                      ? GAMES.filter(g => favorites.includes(g.id))
                      : GAMES.filter(g => g.category === selectedCategory)
                    ).filter(g =>
                      searchQuery === '' || g.name.toLocaleLowerCase(intlLocale(displayLocale)).includes(searchQuery.toLocaleLowerCase(intlLocale(displayLocale)))
                    );

                    if (filtered.length === 0) {
                      return (
                        <div className="flex flex-col items-center justify-center py-20 text-gray-500 gap-4">
                          {selectedCategory === 'FAVOURITE' && searchQuery === '' ? (
                            <>
                              <Star className="w-12 h-12 opacity-20" />
                              <p className="font-bold"><SourceLabel text={"No favorites yet"} /></p>
                            </>
                          ) : (
                            <>
                              <Search className="w-12 h-12 opacity-20" />
                              <p className="font-bold">{searchQuery ? translate('search.noResultsForQuery', { query: searchQuery }) : translate('category.noResultsForSearch')}</p>
                            </>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div className="grid grid-cols-3 gap-4">
                        {filtered.map(game => (
                          <GameGridItem
                            key={`category-service-game-${game.id}`}
                            game={game}
                            isFavorite={favorites.includes(game.id)}
                            onToggleFavorite={(e) => toggleFavorite(game.id, e)}
                            onClick={() => navigateTo('GAME_DETAIL', game)}
                          />
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
              </div>
            </motion.div>
  );
}
