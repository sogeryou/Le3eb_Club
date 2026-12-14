import { SectionTabs, SectionTitleBar } from '../../components/SectionNavigation';
import { ResilientImage } from '../../components/ResilientImage';
import { CommunityLike } from '../CommunityLike';
import { Gamepad2, MessageSquare, Plus, ChevronDown } from 'lucide-react';
import { CommunityPostMeta } from '../CommunityPostMeta';
import { PostImageGrid } from '../PostImageGrid';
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
  return (
            <section key="community" className="mx-auto max-w-2xl">
              <header className="sticky top-0 z-50 bg-[#0f071a]/95 backdrop-blur-md">
                <div className="px-4 sm:px-6">
                  <SectionTitleBar title={t('community')}>
                  <button type="button" aria-label={community.newPost} title={community.newPost} onClick={() => setShowCreatePost(true)} className="grid size-11 shrink-0 place-items-center rounded-full text-purple-200 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-purple-300">
                    <Plus aria-hidden="true" className="size-6" />
                  </button>
                  </SectionTitleBar>
                </div>
                {/* Feed tabs and the game filter share one row. Type and gaps tighten on narrow phones so every label shows in full.
                    Where the row still cannot fit (very large text), "All games" drops out whole, leaving the icons; a chosen
                    game's name is shortened instead, and the tabs scroll sideways last. */}
                <div className="flex items-center gap-2 border-b border-white/10 px-4 sm:px-6">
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
                    className={`group flex h-11 flex-1 items-center justify-end rounded-full focus-visible:outline-2 focus-visible:outline-purple-400 ${selectedGame ? 'min-w-[6.25rem]' : 'min-w-[3.25rem]'}`}
                  >
                    {/* 44px touch target around a 32px chip. The chip is one 32px line: a label that does not fit beside
                        the icon wraps onto a second line, which is clipped, so it is never cut mid-word. */}
                    <span className={`relative flex h-8 max-w-full min-w-0 items-center gap-x-1 overflow-hidden rounded-full bg-white/[0.07] ps-2.5 pe-[1.625rem] text-[length:clamp(0.75rem,3.4vw,0.8125rem)] font-semibold text-gray-300 group-hover:bg-white/10 ${selectedGame ? '' : 'flex-wrap content-start'}`}>
                      <span className="flex h-8 shrink-0 items-center"><Gamepad2 aria-hidden="true" className="size-3.5" /></span>
                      <bdi className={selectedGame ? 'min-w-0 truncate' : 'whitespace-nowrap leading-8'}>{selectedGame?.name ?? community.allGames}</bdi>
                      <ChevronDown aria-hidden="true" className="absolute end-2 top-1/2 size-3.5 -translate-y-1/2" />
                    </span>
                  </button>
                </div>
              </header>

              {communityStatus === 'loading' && !filteredPosts.length ? (
                <p role="status" className="px-4 py-8 text-center text-sm text-gray-300">{community.loading}</p>
              ) : communityStatus === 'error' ? (
                <div role="status" className="space-y-2 px-4 py-8 text-center text-sm">
                  <p>{community.loadError}</p>
                  <button type="button" onClick={() => setCommunityRefresh((previous: number) => previous + 1)} className="min-h-11 rounded-xl px-3 font-semibold text-purple-300">{community.retry}</button>
                </div>
              ) : filteredPosts.length > 0 ? (
                <div ref={restoreCommunityFeedScroll} className="divide-y divide-white/10">
                  {filteredPosts.map(post => {
                    const mine = authUser?.id === post.userId;
                    const openPost = () => navigateTo('POST_DETAIL', { post });
                    return (
                    <article
                      key={post.id}
                      onClick={event => {
                        const target = event.target;
                        if (target instanceof Element && target.closest('button, a')) return;
                        if (window.getSelection()?.isCollapsed === false) return;
                        openPost();
                      }}
                      className="cursor-pointer px-4 pb-1.5 pt-3.5 hover:bg-white/[0.025] sm:px-6"
                    >
                      <button type="button" aria-label={mine ? community.viewPost(post.userName) : 'Profile: ' + post.userName}
                        onClick={() => mine ? openPost() : openCommunityProfile(post.userId)}
                        className="flex min-h-11 max-w-full items-center gap-2.5 rounded-lg text-start">
                        <ResilientImage src={post.userAvatar} kind="avatar" alt="" className="size-11 shrink-0 rounded-full object-cover" />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold"><bdi>{post.userName}</bdi></span>
                          <CommunityPostMeta timestamp={post.timestamp} editedAt={post.editedAt} gameName={post.gameName} />
                        </span>
                      </button>
                      {post.content && <p dir="auto" className="mt-2.5 whitespace-pre-wrap break-words text-[15.5px] leading-normal text-gray-100">{post.content}</p>}
                      {Boolean(post.images?.length) && <div className="mt-2.5"><PostImageGrid images={post.images || []} postId={post.id} /></div>}
                      <div className="-ms-3 mt-1 flex items-center gap-2 text-sm font-semibold text-gray-400">
                        <CommunityLike item={post} language={selectedLanguage} onChange={liked => likeCommunityPost(post, liked)} />
                        <button type="button" aria-label={`${community.comments} ${post.comments}`} onClick={openPost} className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-3 tabular-nums hover:text-gray-200 focus-visible:outline-2 focus-visible:outline-purple-400">
                          <MessageSquare aria-hidden="true" className="size-[18px] shrink-0" />{post.comments}
                        </button>
                      </div>
                    </article>
                    );
                  })}
                </div>
              ) : (
                <div className="mx-auto max-w-lg px-7 py-14 text-center">
                  <h2 className="text-base font-bold">
                    {communityTab === 'FOLLOWING' ? community.followingEmpty : selectedGame ? community.gameEmpty(selectedGame.name) : community.empty}
                  </h2>
                  <p className="mx-auto mt-1 max-w-xs text-sm leading-relaxed text-gray-400">
                    {communityTab === 'FOLLOWING' ? community.followingHint : community.emptyHint}
                  </p>
                  <button type="button" onClick={() => communityTab === 'FOLLOWING' ? setCommunityTab('LATEST') : setShowCreatePost(true)} className={`mt-4 min-h-11 rounded-xl px-5 text-sm font-semibold ${communityTab === 'FOLLOWING' ? 'bg-white/10 text-white hover:bg-white/15' : 'bg-purple-700 text-white hover:bg-purple-600'}`}>
                    {communityTab === 'FOLLOWING' ? community.explore : community.startPost}
                  </button>
                </div>
              )}
            </section>
  );
}
