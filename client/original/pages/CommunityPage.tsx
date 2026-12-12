import { useSourceCopy } from '../../i18n/sourceCopy';





import { SectionTabs, SectionTitleBar } from '../../components/SectionNavigation';




import { ResilientImage } from '../../components/ResilientImage';


import { CommunityLike } from '../CommunityLike';





import React from 'react';
import { Gamepad2, MessageSquare, Plus, ChevronDown, Globe } from 'lucide-react';


import { CommunityPostMeta } from '../CommunityPostMeta';


import { PostImageGrid } from '../PostImageGrid';
import { ModerationBanner } from '../ModerationNotice';



import { usePresentation } from '../presentationModel';
import { accountDeletionCopy } from '../../components/accountDeletionCopy';

export function CommunityPage() {
  const localizeStatic = useSourceCopy();
  const {
    authUser,
    selectedGame,
    communityTab,
    setCommunityTab,
    followedEPals,
    filteredPosts,
    communityStatus,
    setCommunityRefresh,
    likeCommunityPost,
    submitModerationAppeal,
    navigateTo,
    selectedLanguage,
    locale,
    relationProfile,
    openCommunityProfile,
    changeRelationship,
    pendingRelations,
    t,
    setShowCreatePost,
    showCommunityGames,
    setShowCommunityGames,
    restoreCommunityFeedScroll,
    community,
  } = usePresentation();
  const deletionCopy = accountDeletionCopy(locale);
  return (
            <section key="community" className="mx-auto max-w-2xl">
              <header className="sticky top-0 z-50 bg-[#0f071a]/95 backdrop-blur-md">
                <div className="px-4 sm:px-6">
                  <SectionTitleBar title={t('community')}>
                  <button type="button" onClick={() => setShowCreatePost(true)} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-purple-700 px-3 text-sm font-bold hover:bg-purple-600 focus-visible:outline-2 focus-visible:outline-purple-300">
                    <Plus aria-hidden="true" className="size-4" />
                    {community.newPost}
                  </button>
                  </SectionTitleBar>
                </div>
                <div className="px-4 sm:px-6">
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-expanded={showCommunityGames}
                    onClick={() => setShowCommunityGames(true)}
                    className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl border border-purple-400/40 bg-purple-400/10 px-3 text-sm font-semibold text-purple-100 hover:bg-purple-400/15 focus-visible:outline-2 focus-visible:outline-purple-400"
                  >
                    {selectedGame ? <Gamepad2 aria-hidden="true" className="size-4 shrink-0" /> : <Globe aria-hidden="true" className="size-4 shrink-0" />}
                    <bdi className="truncate">{selectedGame?.name ?? community.allGames}</bdi>
                    <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
                  </button>
                </div>
                <div className="mt-1 px-4 sm:px-6">
                  <SectionTabs label={community.feed} selected={communityTab} onSelect={setCommunityTab} options={[
                    { id: 'TRENDING', label: t('trending') },
                    { id: 'LATEST', label: t('latest') },
                    { id: 'FOLLOWING', label: t('following') },
                  ]} />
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
                <div ref={restoreCommunityFeedScroll}>
                  {filteredPosts.map(post => (
                    <article
                      key={post.id}
                      onClick={event => {
                        const target = event.target;
                        if (target instanceof Element && target.closest('button, a')) return;
                        if (window.getSelection()?.isCollapsed === false) return;
                        navigateTo('POST_DETAIL', { post });
                      }}
                      className="cursor-pointer space-y-3 px-4 py-5 hover:bg-white/[0.025] sm:px-6"
                    >
                      <div className="flex items-center gap-3">
                        <div className="relative grid size-11 shrink-0 place-items-center">
                          <ResilientImage src={post.userAvatar} kind="avatar" alt="" className="size-10 rounded-full object-cover" />
                          {authUser && !post.accountDeleted && authUser.id !== post.userId && !followedEPals.has(relationProfile(post.userId)) && (
                            <button type="button"
                              aria-label={(localizeStatic("Follow ", "متابعة ")) + post.userName}
                              disabled={pendingRelations.size > 0}
                              onClick={() => changeRelationship(post.userId, 'follow')}
                              className="group absolute inset-0 size-11 rounded-full focus-visible:outline-2 focus-visible:outline-purple-400 disabled:opacity-60">
                              <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full border-2 border-[#0f071a] bg-purple-600 text-white transition-colors group-hover:bg-purple-500">
                                <Plus className="size-3" strokeWidth={3} />
                              </span>
                            </button>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <button type="button" aria-label={post.accountDeleted ? community.viewPost(deletionCopy.deletedAccount) : authUser?.id !== post.userId ? 'Profile: ' + post.userName : community.viewPost(post.userName)}
                            onClick={() => !post.accountDeleted && authUser?.id !== post.userId ? openCommunityProfile(post.userId) : navigateTo('POST_DETAIL', { post })} className="flex min-h-11 max-w-full flex-col items-start justify-center rounded-lg text-start hover:text-purple-200">
                            <bdi className="max-w-full truncate font-bold">{post.accountDeleted ? deletionCopy.deletedAccount : post.userName}</bdi>
                            <CommunityPostMeta timestamp={post.timestamp} editedAt={post.editedAt} gameName={post.gameName} />
                          </button>
                        </div>
                      </div>
                      {post.accountDeleted ? (
                        <>
                          <p dir="auto" className="text-sm italic text-gray-400">{deletionCopy.deletedPost}</p>
                          <div className="flex items-center gap-4 text-sm text-gray-300">
                            <button type="button" onClick={() => navigateTo('POST_DETAIL', { post })} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 hover:text-purple-200">
                              <MessageSquare aria-hidden="true" className="size-4" />{community.comments} {post.comments}
                            </button>
                          </div>
                        </>
                      ) : post.moderation?.status === 'TAKEN_DOWN' ? (
                        <ModerationBanner
                          targetType="COMMUNITY_POST"
                          targetId={post.id}
                          postId={post.id}
                          moderation={post.moderation}
                          originalContent={post.content}
                          originalImages={post.images}
                          onAppeal={submitModerationAppeal}
                        />
                      ) : (
                        <>
                          {post.moderation?.status === 'RESTORED' && (
                            <ModerationBanner
                              targetType="COMMUNITY_POST"
                              targetId={post.id}
                              postId={post.id}
                              moderation={post.moderation}
                            />
                          )}
                          {post.content && <p dir="auto" className="whitespace-pre-wrap break-words text-base leading-relaxed text-gray-200">{post.content}</p>}
                          <PostImageGrid images={post.images || []} postId={post.id} />
                          <div className="flex items-center gap-4 text-sm text-gray-300">
                            <CommunityLike item={post} language={selectedLanguage} onChange={liked => likeCommunityPost(post, liked)} />
                            <button type="button" onClick={() => navigateTo('POST_DETAIL', { post })} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 hover:text-purple-200">
                              <MessageSquare aria-hidden="true" className="size-4" />{community.comments} {post.comments}
                            </button>
                          </div>
                        </>
                      )}
                    </article>
                  ))}
                </div>
              ) : (
                <div className="mx-auto max-w-lg px-5 py-11 text-center sm:py-16">
                  <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl border border-purple-400/20 bg-purple-500/10 text-purple-300">
                    <MessageSquare aria-hidden="true" className="size-6" />
                  </div>
                  <h2 className="text-lg font-bold">
                    {communityTab === 'FOLLOWING' ? community.followingEmpty : selectedGame ? community.gameEmpty(selectedGame.name) : community.empty}
                  </h2>
                  <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-gray-300">
                    {communityTab === 'FOLLOWING' ? community.followingHint : community.emptyHint}
                  </p>
                  <button type="button" onClick={() => communityTab === 'FOLLOWING' ? setCommunityTab('LATEST') : setShowCreatePost(true)} className="mt-4 min-h-11 rounded-xl border border-purple-400/35 bg-purple-500/10 px-4 text-sm font-semibold text-purple-200 hover:bg-purple-500/20">
                    {communityTab === 'FOLLOWING' ? community.explore : community.startPost}
                  </button>
                </div>
              )}
            </section>
  );
}
