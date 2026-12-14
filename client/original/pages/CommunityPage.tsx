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
                {/* Feed tabs and the game filter share one row. Tabs keep their full labels and the filter label is cut short first;
                    only when even the bare filter does not fit do the tabs scroll sideways. */}
                <div className="flex items-center gap-2 border-b border-white/10 px-4 sm:px-6">
                  <div className="min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>div]:gap-[clamp(0.75rem,4.2vw,1.375rem)] [&_button]:shrink-0 [&_button]:whitespace-nowrap [&_button]:px-0">
                    <SectionTabs label={community.feed} selected={communityTab} onSelect={setCommunityTab} options={[
                      { id: 'TRENDING', label: t('trending') },
                      { id: 'LATEST', label: t('latest') },
                      { id: 'FOLLOWING', label: t('following') },
                    ]} />
                  </div>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={showCommunityGames}
                    onClick={() => setShowCommunityGames(true)}
                    className="group flex h-11 min-w-14 flex-1 items-center justify-end rounded-full focus-visible:outline-2 focus-visible:outline-purple-400"
                  >
                    {/* 44px touch target around a 32px chip. */}
                    <span className="inline-flex h-8 min-w-0 max-w-[9.5rem] items-center gap-1 rounded-full bg-white/[0.07] ps-2.5 pe-2 text-[13px] font-semibold text-gray-300 group-hover:bg-white/10">
                      <Gamepad2 aria-hidden="true" className="size-3.5 shrink-0" />
                      <bdi className="truncate">{selectedGame?.name ?? community.allGames}</bdi>
                      <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" />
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
