


import { CommunityContentMenu } from '../CommunityPostMenu';







import { ResilientImage } from '../../components/ResilientImage';


import { CommunityLike } from '../CommunityLike';
import { CommunityComments } from '../CommunityComments';




import React from 'react';
import { Gamepad2, MessageSquare, ChevronRight, ArrowLeft } from 'lucide-react';


import { CommunityPostMeta } from '../CommunityPostMeta';


import { PostImageGrid } from '../PostImageGrid';
import { ModerationBanner } from '../ModerationNotice';



import { usePresentation } from '../presentationModel';
import { accountDeletionCopy } from '../../components/accountDeletionCopy';

export function PostDetailPage() {
  const {
    authUser,
    selectedPost,
    postStatus,
    setPostRefresh,
    likeCommunityPost,
    likeCommunityComment,
    commentOnCommunityPost,
    submitModerationAppeal,
    navigateTo,
    handleBack,
    EPALS,
    selectedLanguage,
    locale,
    communityCommentFocus,
    community,
  } = usePresentation();
  const deletionCopy = accountDeletionCopy(locale);
  if (!(selectedPost)) return null;
  const isPostTakenDown = !selectedPost.accountDeleted && selectedPost.moderation?.status === 'TAKEN_DOWN';
  return (
            <section key={`post-detail-${selectedPost.id}`} className="mx-auto min-h-dvh max-w-2xl">
              <header className="sticky top-0 z-50 flex min-h-16 items-center gap-2 bg-[#0f071a]/95 px-4 backdrop-blur-md sm:px-6">
                <button type="button" onClick={handleBack} aria-label={community.back} className="grid size-11 place-items-center rounded-xl hover:bg-white/5">
                  <ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" />
                </button>
                <h1 className="text-xl font-bold">{community.post}</h1>
                <CommunityContentMenu post={selectedPost} />
              </header>
              <article className="space-y-4 px-4 py-5 sm:px-6">
                <div className="flex flex-wrap items-center gap-3">
                  <ResilientImage src={selectedPost.userAvatar} kind="avatar" alt="" className="size-11 shrink-0 rounded-full object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-bold"><bdi>{selectedPost.accountDeleted ? deletionCopy.deletedAccount : selectedPost.userName}</bdi></div>
                    <CommunityPostMeta timestamp={selectedPost.timestamp} editedAt={selectedPost.editedAt} gameName={selectedPost.gameName} />
                  </div>
                </div>
                {selectedPost.accountDeleted ? (
                  <p dir="auto" className="text-sm italic text-gray-400">{deletionCopy.deletedPost}</p>
                ) : isPostTakenDown && selectedPost.moderation ? (
                  <ModerationBanner
                    targetType="COMMUNITY_POST"
                    targetId={selectedPost.id}
                    postId={selectedPost.id}
                    moderation={selectedPost.moderation}
                    originalContent={selectedPost.content}
                    originalImages={selectedPost.images}
                    onAppeal={submitModerationAppeal}
                  />
                ) : (
                  <>
                    {selectedPost.moderation?.status === 'RESTORED' && (
                      <ModerationBanner
                        targetType="COMMUNITY_POST"
                        targetId={selectedPost.id}
                        postId={selectedPost.id}
                        moderation={selectedPost.moderation}
                      />
                    )}
                    {selectedPost.content && <p dir="auto" className="whitespace-pre-wrap break-words leading-relaxed text-gray-100">{selectedPost.content}</p>}
                    <PostImageGrid images={selectedPost.images || []} postId={selectedPost.id} />
                    <div className="flex flex-wrap items-center gap-4 text-sm text-gray-300">
                      <CommunityLike item={selectedPost} language={selectedLanguage} onChange={liked => likeCommunityPost(selectedPost, liked)} />
                      <a href="#community-comments" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 hover:text-purple-200">
                        <MessageSquare aria-hidden="true" className="size-4" />{community.comments} {selectedPost.comments}
                      </a>
                    </div>
                  </>
                )}
                {!selectedPost.accountDeleted && !isPostTakenDown && (() => {
                  const author = EPALS.find(epal => epal.userId === selectedPost.userId);
                  if (!author?.services?.some(service => service.variants.length > 0)) return null;
                  return (
                    <button type="button" onClick={() => navigateTo('PROFILE', author)} className="flex min-h-11 items-center gap-2 rounded-xl border border-purple-400/30 px-3 text-sm font-semibold text-purple-200 hover:bg-purple-500/10">
                      <Gamepad2 aria-hidden="true" className="size-4" />{community.viewServices}
                      <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
                    </button>
                  );
                })()}
              </article>
              {!isPostTakenDown && (
                <CommunityComments
                  post={selectedPost}
                  language={selectedLanguage}
                  authUserId={authUser?.id}
                  focusCommentId={communityCommentFocus}
                  status={postStatus}
                  onRetry={() => setPostRefresh((previous: number) => previous + 1)}
                  onLike={(commentId, liked) => likeCommunityComment(selectedPost.id, commentId, liked)}
                  onComment={(clientId, content, replyToId) => commentOnCommunityPost(selectedPost.id, clientId, content, replyToId)}
                  onAppeal={submitModerationAppeal}
                />
              )}
            </section>
  );
}
