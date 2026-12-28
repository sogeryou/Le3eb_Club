import { useState } from 'react';
import { SectionTabs, SectionTitleBar } from '../../components/SectionNavigation';
import { Gamepad2, Plus, ChevronDown, Search, X } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { CommunityPostCard, NextPageSentinel } from '../CommunityPostCard';
import { usePresentation } from '../presentationModel';

export function CommunityPage() {
  const {
    authUser,
    selectedGame,
    communityTab,
    setCommunityTab,
    filteredPosts,
    communityStatus,
    setCommunityRefresh,
    likeCommunityPost,
    navigateTo,
    selectedLanguage,
    openCommunityProfile,
    t,
    setShowCreatePost,
    showCommunityGames,
    setShowCommunityGames,
    restoreCommunityFeedScroll,
    community,
  } = usePresentation();
  const { communitySearch, setCommunitySearch, communityQuery, communityCursor, communityMore, loadMoreCommunity } = useApp();
  // The search box opens under the title; it stays open while it holds words.
  const [searching, setSearching] = useState(Boolean(communitySearch));
  const closeSearch = () => { setSearching(false); setCommunitySearch(''); };
  return (
            <section key="community" className="mx-auto max-w-2xl">
              <header className="sticky top-0 z-50 bg-canvas/95 backdrop-blur-md">
                <div className="ps-4 pe-1.5 sm:px-6">
                  <SectionTitleBar title={t('community')}>
                  <button type="button" aria-label={community.search} title={community.search} aria-expanded={searching}
                    onClick={() => searching ? closeSearch() : setSearching(true)}
                    className="me-2 grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-ink">
                    <Search aria-hidden="true" className="size-[22px]" />
                  </button>
                  <button type="button" aria-label={community.newPost} title={community.newPost} onClick={() => setShowCreatePost(true)} className="grid size-11 shrink-0 place-items-center rounded-full text-brand-ink hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-ink">
                    <Plus aria-hidden="true" className="size-6" />
                  </button>
                  </SectionTitleBar>
                </div>
                {searching && <div className="relative px-4 pb-2 sm:px-6">
                  <input type="search" autoFocus aria-label={community.search} value={communitySearch} maxLength={128}
                    onChange={event => setCommunitySearch(event.target.value)} placeholder={community.searchPlaceholder}
                    className="block h-11 w-full min-w-0 rounded-xl bg-surface-1 pe-11 ps-3.5 text-[15px] outline-none placeholder:text-ink-3 focus:ring-2 focus:ring-brand [&::-webkit-search-cancel-button]:hidden" />
                  {communitySearch && <button type="button" aria-label={community.clearSearch} onClick={() => setCommunitySearch('')}
                    className="absolute end-4 top-0 grid size-11 place-items-center text-ink-2 sm:end-6"><X aria-hidden="true" className="size-4" /></button>}
                </div>}
                {/* Feed tabs and the game filter share one row. Type and gaps tighten on narrow phones so every label shows in full.
                    Where the row still cannot fit (very large text), "All games" drops out whole, leaving the icons; a chosen
                    game's name is shortened instead, and the tabs scroll sideways last. */}
                <div className="flex items-center gap-2 border-b border-line px-4 sm:px-6">
                  <div className="min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>div]:gap-[clamp(0.625rem,calc(8.4vw_-_1.125rem),1.375rem)] [&_button]:shrink-0 [&_button]:whitespace-nowrap [&_button]:px-0 [&_button]:text-[length:clamp(0.875rem,3.85vw,0.9375rem)]">
                    <SectionTabs label={community.feed} selected={communityTab} onSelect={setCommunityTab} options={[
                      { id: 'TRENDING', label: t('trending') },
                      { id: 'LATEST', label: t('latest') },
                      { id: 'FOLLOWING', label: community.following },
                    ]} />
                  </div>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={showCommunityGames}
                    onClick={() => setShowCommunityGames(true)}
                    className={`group flex h-11 flex-1 items-center justify-end rounded-full focus-visible:outline-2 focus-visible:outline-brand-ink ${selectedGame ? 'min-w-[6.25rem]' : 'min-w-[3.25rem]'}`}
                  >
                    {/* 44px touch target around a 32px chip. The chip is one 32px line: a label that does not fit beside
                        the icon wraps onto a second line, which is clipped, so it is never cut mid-word. */}
                    <span className={`relative flex h-8 max-w-full min-w-0 items-center gap-x-1 overflow-hidden rounded-full bg-surface-1 ps-2.5 pe-[1.625rem] text-[length:clamp(0.75rem,3.4vw,0.8125rem)] font-semibold text-ink-2 group-hover:bg-surface-2 ${selectedGame ? '' : 'flex-wrap content-start'}`}>
                      <span className="flex h-8 shrink-0 items-center"><Gamepad2 aria-hidden="true" className="size-3.5" /></span>
                      <bdi className={selectedGame ? 'min-w-0 truncate' : 'whitespace-nowrap leading-8'}>{selectedGame?.name ?? community.allGames}</bdi>
                      <ChevronDown aria-hidden="true" className="absolute end-2 top-1/2 size-3.5 -translate-y-1/2" />
                    </span>
                  </button>
                </div>
              </header>

              {communityStatus === 'loading' && !filteredPosts.length ? (
                <p role="status" className="px-4 py-8 text-center text-sm text-ink-2">{community.loading}</p>
              ) : communityStatus === 'error' ? (
                <div role="status" className="space-y-2 px-4 py-8 text-center text-sm">
                  <p>{community.loadError}</p>
                  <button type="button" onClick={() => setCommunityRefresh((previous: number) => previous + 1)} className="min-h-11 rounded-xl px-3 font-semibold text-brand-ink">{community.retry}</button>
                </div>
              ) : filteredPosts.length > 0 ? (
                <div ref={restoreCommunityFeedScroll} className="divide-y divide-line">
                  {filteredPosts.map(post => (
                    <CommunityPostCard key={post.id} post={post} mine={authUser?.id === post.userId} language={selectedLanguage} copy={community}
                      onOpen={() => navigateTo('POST_DETAIL', { post })} onProfile={() => openCommunityProfile(post.userId)}
                      onLike={liked => likeCommunityPost(post, liked)} />
                  ))}
                  {communityCursor && <NextPageSentinel status={communityMore} copy={community} onLoad={() => void loadMoreCommunity()} />}
                </div>
              ) : communityQuery ? (
                <div className="mx-auto max-w-lg px-7 py-14 text-center">
                  <h2 className="text-base font-bold">{community.searchEmpty}</h2>
                  <p className="mx-auto mt-1 max-w-xs text-sm leading-relaxed text-ink-2">{community.searchHint}</p>
                  <button type="button" onClick={closeSearch} className="mt-4 min-h-11 rounded-xl bg-surface-2 px-5 text-sm font-semibold text-white hover:bg-surface-3">{community.clearSearch}</button>
                </div>
              ) : (
                <div className="mx-auto max-w-lg px-7 py-14 text-center">
                  <h2 className="text-base font-bold">
                    {communityTab === 'FOLLOWING' ? community.followingEmpty : selectedGame ? community.gameEmpty(selectedGame.name) : community.empty}
                  </h2>
                  <p className="mx-auto mt-1 max-w-xs text-sm leading-relaxed text-ink-2">
                    {communityTab === 'FOLLOWING' ? community.followingHint : community.emptyHint}
                  </p>
                  <button type="button" onClick={() => communityTab === 'FOLLOWING' ? setCommunityTab('LATEST') : setShowCreatePost(true)} className={`mt-4 min-h-11 rounded-xl px-5 text-sm font-semibold ${communityTab === 'FOLLOWING' ? 'bg-surface-2 text-white hover:bg-surface-3' : 'bg-brand text-white hover:bg-brand/90'}`}>
                    {communityTab === 'FOLLOWING' ? community.explore : community.startPost}
                  </button>
                </div>
              )}
            </section>
  );
}
