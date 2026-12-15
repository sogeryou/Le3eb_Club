import { CommunityContentMenu } from '../CommunityPostMenu';
import { ResilientImage } from '../../components/ResilientImage';
import { RelativeEventTime } from '../../components/RelativeEventTime';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { CommunityLike } from '../CommunityLike';
import { CommunityComments } from '../CommunityComments';
import { MessageSquare, ArrowLeft } from 'lucide-react';
import { PostImageGrid } from '../PostImageGrid';
import { ModerationBanner } from '../ModerationNotice';
import { usePresentation } from '../presentationModel';

export function PostDetailPage() {
  const localizeStatic = useSourceCopy();
  const {
    authUser,
    selectedPost,
    postStatus,
    setPostRefresh,
    likeCommunityPost,
    likeCommunityComment,
    commentOnCommunityPost,
    submitModerationAppeal,
    handleBack,
    openCommunityProfile,
    selectedLanguage,
    communityCommentFocus,
    community,
  } = usePresentation();
  if (!(selectedPost)) return null;
  const isPostTakenDown = selectedPost.moderation?.status === 'TAKEN_DOWN';
  const mine = authUser?.id === selectedPost.userId;
  // Author row: "Name · time" with the game on the next line.
  const author = (
    <>
      <ResilientImage src={selectedPost.userAvatar} kind="avatar" alt="" className="size-11 shrink-0 rounded-full object-cover" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-1.5">
          <bdi className="min-w-0 truncate text-[15px] font-semibold">{selectedPost.userName}</bdi>
          <span className="flex shrink-0 items-baseline gap-1.5 text-[13px] text-gray-400">
            <span aria-hidden="true">·</span>
            <RelativeEventTime timestamp={selectedPost.timestamp} className="whitespace-nowrap" />
            {selectedPost.editedAt && <span>· {localizeStatic("Edited", "تم التعديل")}</span>}
          </span>
        </span>
        {selectedPost.gameName && <span className="mt-0.5 block truncate text-xs text-gray-400"><bdi>{selectedPost.gameName}</bdi></span>}
      </span>
    </>
  );
  return (
            <section key={`post-detail-${selectedPost.id}`} className="mx-auto min-h-dvh max-w-2xl">
              <header className="sticky top-0 z-50 flex min-h-14 items-center gap-1 bg-[#0f071a]/95 px-2 backdrop-blur-md sm:px-4">
                <button type="button" onClick={handleBack} aria-label={community.back} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10">
                  <ArrowLeft aria-hidden="true" className="size-6 rtl:rotate-180" />
                </button>
                <h1 className="min-w-0 truncate text-lg font-bold">{community.post}</h1>
                <CommunityContentMenu post={selectedPost} />
              </header>
              <article className="px-4 pb-1.5 pt-1.5 sm:px-6">
                {mine || selectedPost.accountDeleted ? (
                  <div className="flex min-h-11 items-center gap-2.5">{author}</div>
                ) : (
                  <button type="button" aria-label={'Profile: ' + selectedPost.userName} onClick={() => openCommunityProfile(selectedPost.userId)}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-lg text-start focus-visible:outline-2 focus-visible:outline-purple-400">{author}</button>
                )}
                {isPostTakenDown && selectedPost.moderation ? (
                  <div className="mt-3 pb-3">
                    <ModerationBanner
                      targetType="COMMUNITY_POST"
                      targetId={selectedPost.id}
                      postId={selectedPost.id}
                      moderation={selectedPost.moderation}
                      originalContent={selectedPost.content}
                      originalImages={selectedPost.images}
                      onAppeal={submitModerationAppeal}
                    />
                  </div>
                ) : (
                  <>
                    {selectedPost.content && <p dir="auto" className="mt-3 whitespace-pre-wrap break-words text-base leading-normal text-gray-100">{selectedPost.content}</p>}
                    {Boolean(selectedPost.images?.length) && <div className="mt-3"><PostImageGrid images={selectedPost.images || []} postId={selectedPost.id} /></div>}
                    <div className="-ms-3 mt-1 flex items-center gap-2 text-sm font-semibold text-gray-400">
                      <CommunityLike item={selectedPost} language={selectedLanguage} onChange={liked => likeCommunityPost(selectedPost, liked)} />
                      <a href="#community-comments" aria-label={`${community.comments} ${selectedPost.comments}`} className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-3 tabular-nums hover:text-gray-200 focus-visible:outline-2 focus-visible:outline-purple-400">
                        <MessageSquare aria-hidden="true" className="size-[18px] shrink-0" />{selectedPost.comments}
                      </a>
                    </div>
                  </>
                )}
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
