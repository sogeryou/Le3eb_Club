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
import { useI18n } from '../i18n/I18nProvider';
import { restrictionMessage } from '../i18n/restrictionCopy';
import { wordlistBlock, wordlistMessage } from '../i18n/wordlistCopy';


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
  const copy = useCommunityCopy(language);
  const { locale } = useI18n();
  const [sort, setSort] = useState<'likes' | 'time'>('likes');
  const sortLabel = sort === 'likes' ? copy.sortByLikes : copy.sortByTime;
  // A deleted comment leaves no placeholder. The server leaves it out of the list and lists the
  // replies that outlive it at the top level, so the list always matches the comment count. An
  // older server still sent a `deleted` row; its replies get the same treatment here.
  const comments = (post.commentsList ?? [])
    .flatMap(comment => comment.deleted ? (comment.replies ?? []) : [comment])
    .sort((a, b) => (sort === 'likes' ? b.likes - a.likes : 0) || b.timestamp - a.timestamp || a.id.localeCompare(b.id));
  const [target, setTarget] = useState<PostComment | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | false>(false);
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
    } catch (failure) {
      setError(wordlistBlock(failure) ? wordlistMessage(locale, 'comment') : restrictionMessage(locale, failure) ?? copy.replyError);
    } finally {
      setSending(false);
    }
  }

  // One comment: "Name · time", a grey "Reply to X" line for replies, the text, then one row of actions.
  function commentRow(comment: PostComment, nested = false) {
    const takenDown = comment.moderation?.status === 'TAKEN_DOWN';
    const expanded = target?.id === comment.id;
    const startReply = (opener_: HTMLButtonElement | null) => {
      if (sending) return;
      opener.current = opener_;
      if (!expanded) requestId.current = null;
      setTarget(comment);
      editor.current?.focus();
    };
    return (
      <div id={'community-comment-' + comment.id} className={`flex scroll-mt-20 gap-2.5 rounded-lg pt-3 ${expanded ? 'bg-brand-soft' : ''}`}>
        <ResilientImage src={comment.userAvatar} kind="avatar" alt="" className={`${nested ? 'size-[26px]' : 'size-9'} shrink-0 rounded-full object-cover`} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline gap-1.5">
            <bdi className="min-w-0 truncate text-sm font-semibold">{comment.userName}</bdi>
            <span className="flex shrink-0 items-baseline gap-1.5 text-[13px] text-ink-2">
              <span aria-hidden="true">·</span>
              <RelativeEventTime timestamp={comment.timestamp} className="whitespace-nowrap" />
            </span>
          </div>
          {comment.replyToUserName && <p className="mt-px truncate text-[13px] text-ink-2">{copy.replyTo(comment.replyToUserName)}</p>}
          {takenDown && comment.moderation ? (
            <div className="mt-1.5 flex items-start gap-2">
              <div className="min-w-0 flex-1">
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
              {authUserId && <div className="-me-3 shrink-0"><CommunityContentMenu post={post} commentId={comment.id} commentUserId={comment.userId} /></div>}
            </div>
          ) : (
            <>
              {/* Text stays on the reading edge under the name; <bdi> keeps other-script text in its own order. */}
              <p onClick={() => { if (window.getSelection()?.isCollapsed !== false) startReply(null); }}
                className="mt-0.5 cursor-pointer whitespace-pre-wrap break-words text-[15px] leading-snug text-ink"><bdi>{comment.content}</bdi></p>
              <div className="-ms-3 flex items-center gap-2 text-[13px] font-semibold text-ink-2">
                <CommunityLike item={comment} label={copy.commentLikes(comment.userName)} language={language} onChange={liked => onLike(comment.id, liked)} />
                <button
                  type="button"
                  aria-label={copy.replyTo(comment.userName)}
                  aria-expanded={expanded}
                  aria-controls="community-reply"
                  disabled={sending}
                  onClick={event => startReply(event.currentTarget)}
                  className="inline-flex h-11 min-w-11 items-center justify-center rounded-lg px-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand-ink"
                >{copy.reply}</button>
                {authUserId && <div className="-me-3 ms-auto shrink-0"><CommunityContentMenu post={post} commentId={comment.id} commentUserId={comment.userId} /></div>}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <section id="community-comments" aria-labelledby="community-comments-title" className="scroll-mt-16 border-t border-line px-4 pb-36 pt-2 sm:px-6">
      <div className="flex items-center justify-between gap-x-3">
        <h2 id="community-comments-title" className="text-base font-bold">
          {copy.comments} <span className="ms-1 font-semibold text-ink-2">{post.comments}</span>
        </h2>
        <button
          type="button"
          aria-label={copy.sortBy(sortLabel)}
          onClick={() => setSort(current => current === 'likes' ? 'time' : 'likes')}
          className="-me-3 inline-flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-brand-ink hover:bg-surface-1 focus-visible:outline-2 focus-visible:outline-brand-ink"
        >
          <ArrowDownUp aria-hidden="true" className="size-[18px]" />
          {sortLabel}
        </button>
      </div>
      {comments.length ? (
        <ul>
          {comments.map(comment => (
            <li key={comment.id}>
              {commentRow(comment)}
              {Boolean(comment.replies?.length) && (
                // Replies: indented, with one grey line down the start edge.
                <ul className="mb-1 ms-[17px] border-s-2 border-line ps-3">
                  {comment.replies?.map(reply => <li key={reply.id}>{commentRow(reply, true)}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ul>
      ) : status === 'loading' ? (
        <p role="status" className="py-3 text-sm text-ink-2">{copy.loading}</p>
      ) : status === 'ready' ? <p className="py-10 text-center text-sm text-ink-2">{copy.noComments}</p> : null}
      {status === 'error' && (
        <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
          <p>{copy.commentsLoadError}</p>
          <button type="button" onClick={onRetry} className="min-h-11 rounded-lg px-2 font-semibold text-brand-ink">{copy.retry}</button>
        </div>
      )}
      <form id="community-reply" onSubmit={sendComment} style={{ bottom: keyboardInset }} className="fixed inset-x-0 z-50 border-t border-line bg-canvas pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-2xl px-4 py-2 sm:px-6">
          {target && (
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="community-reply-text" className="min-w-0 truncate text-sm font-semibold text-brand-ink">{copy.replyTo(target.userName)}</label>
              <button type="button" aria-label={copy.close} disabled={sending} onClick={clearReply} className="grid size-11 shrink-0 place-items-center rounded-lg text-ink-2 hover:bg-surface-2">
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea
              id="community-reply-text"
              aria-label={target ? undefined : copy.addComment}
              placeholder={copy.addComment}
              ref={editor}
              dir={draft ? 'auto' : undefined}
              value={draft}
              onChange={event => { requestId.current = null; setError(shown => shown === wordlistMessage(locale, 'comment') ? false : shown); setDraft(event.target.value); }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'community-reply-error' : undefined}
              maxLength={communityCommentLimit}
              disabled={sending}
              rows={1}
              className="min-h-11 min-w-0 flex-1 resize-none rounded-[22px] bg-surface-1 px-4 py-2.5 text-base placeholder:text-ink-2 focus-visible:outline-2 focus-visible:outline-brand-ink"
            />
            <button type="submit" disabled={!draft.trim() || sending} className="h-11 min-w-16 rounded-xl bg-brand px-4 text-sm font-bold text-white enabled:hover:bg-brand/90 disabled:opacity-45">{copy.send}</button>
          </div>
          {error && <p role="alert" id="community-reply-error" className="mt-1 text-sm text-red-300">{error}</p>}
        </div>
      </form>
    </section>
  );
}
