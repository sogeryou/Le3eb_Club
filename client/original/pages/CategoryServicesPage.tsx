import { intlLocale } from '../../i18n/format';
import { useI18n } from '../../i18n/I18nProvider';
import { GameDirectoryGrid } from '../GameDirectoryGrid';
import React from 'react';
import { motion } from 'motion/react';
import { PageHeader } from '../../components/PageHeader';
import { EqualTabs } from '../../components/SectionNavigation';
import { GameGridItem } from '../companionCards';
import { usePresentation } from '../presentationModel';

export function CategoryServicesPage() {
 const { locale: displayLocale, t: translate } = useI18n();

  const {
    selectedCategory,
    setSelectedCategory,
    searchQuery,
    favorites,
    navigateTo,
    handleBack,
    toggleFavorite,

    GAMES,
  } = usePresentation();
  return (
            <motion.div
              key="category_services"
              className="min-h-[calc(100dvh-5rem)] pb-6"
            >
              {/* Header */}
              <div className="sticky top-0 z-50 bg-[#0f071a]/90 backdrop-blur-md">
                <PageHeader title={translate('category.servicesTitle')} onBack={handleBack} />
                <EqualTabs label={translate('category.servicesTitle')} selected={selectedCategory} onSelect={setSelectedCategory}
                  options={[
                    { id: 'FAVOURITE', label: translate('category.tabFavorite') },
                    { id: 'GAMES', label: translate('apply.tabGames') },
                    { id: 'CHILLING', label: translate('category.tabChilling') },
                  ]} />
              </div>

              <div className="px-4">
                {selectedCategory === 'GAMES' ? (
                  <GameDirectoryGrid games={GAMES} favorites={favorites} onFavorite={toggleFavorite}
                    onSelect={game => navigateTo('GAME_DETAIL', game)} />
              ) : (
                <div className="pt-3">
                  {(() => {
                    const filtered = (selectedCategory === 'FAVOURITE'
                      ? GAMES.filter(g => favorites.includes(g.id))
                      : GAMES.filter(g => g.category === selectedCategory)
                    ).filter(g =>
                      searchQuery === '' || g.name.toLocaleLowerCase(intlLocale(displayLocale)).includes(searchQuery.toLocaleLowerCase(intlLocale(displayLocale)))
                    );

                    if (filtered.length === 0) {
                      return (
                        <p className="px-3.5 py-11 text-center text-base font-bold text-white">
                          {selectedCategory === 'FAVOURITE' && searchQuery === ''
                            ? translate('category.noFavoritesYet')
                            : searchQuery ? translate('search.noResultsForQuery', { query: searchQuery }) : translate('category.noResultsForSearch')}
                        </p>
                      );
                    }

                    return (
                      <div className="grid grid-cols-3 gap-2.5">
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
