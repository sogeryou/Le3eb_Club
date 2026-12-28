import { MessageSquare } from 'lucide-react';
import type { Post } from '@shared/types';
import { ResilientImage } from '../components/ResilientImage';
import { CommunityLike } from './CommunityLike';
import { CommunityPostMeta } from './CommunityPostMeta';
import type { CommunityLanguage, communityCopy } from './communityCopy';
import { PostImageGrid } from './PostImageGrid';

/** One post in a list (the community feed, My Favourites): author, text, images, likes and comments. */
export function CommunityPostCard({ post, mine, language, copy, onOpen, onProfile, onLike }: {
  post: Post;
  mine: boolean;
  language: CommunityLanguage;
  copy: typeof communityCopy.English;
  onOpen: () => void;
  onProfile: () => void;
  onLike: (liked: boolean) => Promise<void>;
}) {
  return (
    <article
      data-community-post={post.id}
      onClick={event => {
        const target = event.target;
        if (target instanceof Element && target.closest('button, a')) return;
        if (window.getSelection()?.isCollapsed === false) return;
        onOpen();
      }}
      className="cursor-pointer px-4 pb-1.5 pt-3.5 hover:bg-surface-1 sm:px-6"
    >
      <button type="button" aria-label={mine ? copy.viewPost(post.userName) : 'Profile: ' + post.userName}
        onClick={() => mine ? onOpen() : onProfile()}
        className="flex min-h-11 max-w-full items-center gap-2.5 rounded-lg text-start">
        <ResilientImage src={post.userAvatar} kind="avatar" alt="" className="size-11 shrink-0 rounded-full object-cover" />
        <span className="min-w-0">
          <span className="block truncate font-semibold"><bdi>{post.userName}</bdi></span>
          <CommunityPostMeta timestamp={post.timestamp} editedAt={post.editedAt} gameName={post.gameName} />
        </span>
      </button>
      {post.content && <p dir="auto" className="mt-2.5 whitespace-pre-wrap break-words text-[15.5px] leading-normal text-ink">{post.content}</p>}
      {Boolean(post.images?.length) && <div className="mt-2.5"><PostImageGrid images={post.images || []} postId={post.id} /></div>}
      <div className="-ms-3 mt-1 flex items-center gap-2 text-sm font-semibold text-ink-2">
        <CommunityLike item={post} language={language} onChange={onLike} />
        <button type="button" aria-label={`${copy.comments} ${post.comments}`} onClick={onOpen} className="inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-3 tabular-nums hover:text-ink focus-visible:outline-2 focus-visible:outline-brand-ink">
          <MessageSquare aria-hidden="true" className="size-[18px] shrink-0" />{post.comments}
        </button>
      </div>
    </article>
  );
}

/** The end of a paged list: reads the next page as it scrolls into view, or offers Retry after a failure. */
export function NextPageSentinel({ status, copy, onLoad }: {
  status: 'idle' | 'loading' | 'error';
  copy: Pick<typeof communityCopy.English, 'loadingMore' | 'loadMoreError' | 'retry'>;
  onLoad: () => void;
}) {
  return <div data-next-page className="px-4 py-4 text-center text-sm text-ink-2" ref={node => {
    if (!node || status === 'error') return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); onLoad(); }
    }, { rootMargin: '240px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }}>
    {status === 'error'
      ? <p role="alert">{copy.loadMoreError} <button type="button" onClick={onLoad} className="min-h-11 font-semibold text-brand-ink">{copy.retry}</button></p>
      : <p role="status">{copy.loadingMore}</p>}
  </div>;
}
