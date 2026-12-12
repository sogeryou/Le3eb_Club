import { useSourceCopy } from '../i18n/sourceCopy';
import { CommunityContentMenu } from './CommunityPostMenu';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowDownUp, X } from 'lucide-react';
import { communityCommentLimit } from '@shared/community';
import type { ModerationTargetType } from '@shared/moderation';
import type { Post, PostComment } from '@shared/types';
import { CommunityLike } from './CommunityLike';
import { ModerationBanner } from './ModerationNotice';
import { ResilientImage } from '../components/ResilientImage';
import { RelativeEventTime } from '../components/RelativeEventTime';
import { useCommunityCopy, type CommunityLanguage } from './communityCopy';
import { useApp } from '../app/AppContext';
import { accountDeletionCopy } from '../components/accountDeletionCopy';

export function CommunityComments({ post, language, status, authUserId, focusCommentId, onRetry, onLike, onComment, onAppeal }: {
  post: Post;
  language: CommunityLanguage;
  authUserId?: string;
  focusCommentId?: string;
  status: 'loading' | 'ready' | 'error';
  onRetry: () => void;
  onLike: (commentId: string, liked: boolean) => Promise<void>;
  onComment: (clientId: string, content: string, replyToId?: string) => Promise<void>;
  onAppeal?: (input: { targetType: ModerationTargetType; targetId: string; postId: string; reason: string }) => Promise<void>;
}) {
  const localizeStatic = useSourceCopy();
  const { locale } = useApp();
  const deletionCopy = accountDeletionCopy(locale);
  const copy = useCommunityCopy(language);
  const [sort, setSort] = useState<'likes' | 'time'>('likes');
  const sortLabel = sort === 'likes' ? copy.sortByLikes : copy.sortByTime;
  const comments = [...(post.commentsList ?? [])].sort((a, b) =>
    (sort === 'likes' ? b.likes - a.likes : 0) || b.timestamp - a.timestamp || a.id.localeCompare(b.id));
  const [target, setTarget] = useState<PostComment | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);
  const [keyboardInset, setKeyboardInset] = useState(0);
  const requestId = useRef<string | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (target) editor.current?.focus();
  }, [target]);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const resize = () => setKeyboardInset(Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop));
    viewport.addEventListener('resize', resize);
    viewport.addEventListener('scroll', resize);
    resize();
    return () => {
      viewport.removeEventListener('resize', resize);
      viewport.removeEventListener('scroll', resize);
    };
  }, []);

  useEffect(() => {
    if (status !== 'ready' || !focusCommentId) return;
    const frame = requestAnimationFrame(() => document.getElementById('community-comment-' + focusCommentId)?.scrollIntoView({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [status, focusCommentId]);

  function clearReply() {
    setTarget(null);
    requestId.current = null;
    opener.current?.focus();
  }

  async function sendComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true);
    setError(false);
    requestId.current ??= crypto.randomUUID();
    try {
      await onComment(requestId.current, draft.trim(), target?.id);
      requestId.current = null;
      setTarget(null);
      setDraft('');
    } catch {
      setError(true);
    } finally {
      setSending(false);
    }
  }

  function commentRow(comment: PostComment, nested = false) {
    if (comment.deleted) return <p className="ms-12 py-2 text-sm text-gray-400">{localizeStatic('Comment deleted', 'تم حذف التعليق')}</p>;
    if (comment.accountDeleted) {
      return (
        <div id={'community-comment-' + comment.id} className="flex items-start gap-3 py-1.5">
          {!nested && <ResilientImage src="" kind="avatar" alt="" className="size-9 shrink-0 rounded-full object-cover" />}
          <span className="min-w-0 flex-1">
            <bdi className="block break-words text-sm font-semibold text-gray-400">{deletionCopy.deletedAccount}</bdi>
            <span className="flex flex-wrap items-baseline gap-x-1.5 text-xs text-gray-400">
              <RelativeEventTime timestamp={comment.timestamp} className="whitespace-nowrap" />
            </span>
            <span dir="auto" className="mt-1 block text-sm italic text-gray-400">{deletionCopy.deletedComment}</span>
          </span>
        </div>
      );
    }
    if (comment.moderation?.status === 'TAKEN_DOWN') {
      return (
        <div id={'community-comment-' + comment.id} className="space-y-2 py-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              {!nested && <ResilientImage src={comment.userAvatar} kind="avatar" alt="" className="size-9 shrink-0 rounded-full object-cover" />}
              <div className="min-w-0">
                <bdi className="block truncate text-sm font-semibold">{comment.userName}</bdi>
                <RelativeEventTime timestamp={comment.timestamp} className="block text-xs text-gray-400" />
              </div>
            </div>
            {authUserId && <CommunityContentMenu post={post} commentId={comment.id} commentUserId={comment.userId} />}
          </div>
          <ModerationBanner
            targetType="COMMUNITY_COMMENT"
            targetId={comment.id}
            postId={post.id}
            moderation={comment.moderation}
            originalContent={comment.content}
            compact
            onAppeal={onAppeal}
          />
        </div>
      );
    }
    const expanded = target?.id === comment.id;
    return (
      <div id={'community-comment-' + comment.id} className="space-y-2">
        {comment.moderation?.status === 'RESTORED' && (
          <ModerationBanner
            targetType="COMMUNITY_COMMENT"
            targetId={comment.id}
            postId={post.id}
            moderation={comment.moderation}
            compact
          />
        )}
        <div className="flex items-start gap-1">
          <button
            type="button"
            aria-label={copy.replyTo(comment.userName)}
            aria-expanded={expanded}
            aria-controls="community-reply"
            disabled={sending}
            onClick={event => {
              opener.current = event.currentTarget;
              if (!expanded) requestId.current = null;
              setTarget(comment);
              editor.current?.focus();
            }}
            className={`flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-lg py-1.5 text-start hover:bg-white/[0.035] focus-visible:outline-2 focus-visible:outline-purple-400 ${expanded ? 'bg-purple-500/10' : ''}`}
          >
            {!nested && <ResilientImage src={comment.userAvatar} kind="avatar" alt="" className="size-9 shrink-0 rounded-full object-cover" />}
            <span className="min-w-0 flex-1">
              <bdi className="block break-words text-sm font-semibold">{comment.userName}</bdi>
              <span className="flex flex-wrap items-baseline gap-x-1.5 text-xs text-gray-400">
                <RelativeEventTime timestamp={comment.timestamp}
                  className="whitespace-nowrap" />
                {comment.replyToUserName && <>
                  <span aria-hidden="true">·</span>
                  <span>{copy.replyTo(comment.replyToUserName)}</span>
                </>}
              </span>
              <span dir="auto" className="mt-1 block whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-300">{comment.content}</span>
            </span>
          </button>
          <CommunityLike item={comment} label={copy.commentLikes(comment.userName)} language={language} onChange={liked => onLike(comment.id, liked)} />
          {authUserId && <CommunityContentMenu post={post} commentId={comment.id} commentUserId={comment.userId} />}
        </div>
      </div>
    );
  }

  return (
    <section id="community-comments" aria-labelledby="community-comments-title" className="scroll-mt-20 border-t border-white/10 px-4 pb-36 pt-5 sm:px-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3">
        <h2 id="community-comments-title" className="text-base font-bold">
          {copy.comments} <span className="ms-1 text-sm font-medium text-gray-400">{post.comments}</span>
        </h2>
        <button
          type="button"
          aria-label={copy.sortBy(sortLabel)}
          onClick={() => setSort(current => current === 'likes' ? 'time' : 'likes')}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-purple-200 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-purple-400"
        >
          <ArrowDownUp aria-hidden="true" className="size-4" />
          {sortLabel}
        </button>
      </div>
      {comments.length ? (
        <ul className="divide-y divide-white/10">
          {comments.map(comment => (
            <li key={comment.id} className="py-3">
              {commentRow(comment)}
              {Boolean(comment.replies?.length) && (
                <ul className="ms-12 mt-2 space-y-1 border-s border-white/10 ps-3">
                  {comment.replies?.map(reply => <li key={reply.id}>{commentRow(reply, true)}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      ) : status === 'loading' ? (
        <p role="status" className="py-3 text-sm text-gray-400">{copy.loading}</p>
      ) : status === 'ready' ? <p className="py-3 text-sm text-gray-400">{copy.noComments}</p> : null}
      {status === 'error' && (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-gray-300">
          <p>{copy.commentsLoadError}</p>
          <button type="button" onClick={onRetry} className="min-h-11 rounded-lg px-2 font-semibold text-purple-300">{copy.retry}</button>
        </div>
      )}
      <form id="community-reply" onSubmit={sendComment} style={{ bottom: keyboardInset }} className="fixed inset-x-0 z-50 border-t border-white/10 bg-[#160d22] pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-2xl px-4 py-2 sm:px-6">
          {target && (
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="community-reply-text" className="min-w-0 truncate text-sm font-semibold text-purple-200">{copy.replyTo(target.userName)}</label>
              <button type="button" aria-label={copy.close} disabled={sending} onClick={clearReply} className="grid size-11 shrink-0 place-items-center rounded-lg text-gray-300 hover:bg-white/10">
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea
              id="community-reply-text"
              aria-label={target ? undefined : copy.addComment}
              placeholder={target ? undefined : copy.addComment}
              ref={editor}
              dir={draft ? 'auto' : undefined}
              value={draft}
              onChange={event => { requestId.current = null; setDraft(event.target.value); }}
              maxLength={communityCommentLimit}
              disabled={sending}
              rows={1}
              className="min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-white/10 bg-[#0f071a] px-3 py-2.5 text-base focus-visible:outline-2 focus-visible:outline-purple-400"
            />
            <button type="submit" disabled={!draft.trim() || sending} className="min-h-11 rounded-xl bg-purple-700 px-4 text-sm font-bold text-white enabled:hover:bg-purple-600 disabled:opacity-45">{copy.send}</button>
          </div>
          {error && <p role="alert" className="mt-1 text-sm text-red-300">{copy.replyError}</p>}
        </div>
      </form>
    </section>
  );
}
