import { useCallback, useEffect, useRef, useState } from 'react';
import type { Post } from '@shared/types';
import { ApiResponseError } from '@shared/apiClient';
import { useApp } from '../../app/AppContext';
import { PageHeader } from '../../components/PageHeader';
import { communityApi } from '../../services/communityApi';
import { CommunityPostCard, NextPageSentinel } from '../CommunityPostCard';
import { usePresentation } from '../presentationModel';

/**
 * My Favourites (Me > My Favourites): the posts the user bookmarked, newest post first, read a page
 * at a time. Only the user sees this list. The v4 prototype has no screen for it, so it sits in Me.
 */
export function CommunityFavoritesPage() {
  const { authToken, authUser, navigateTo, handleBack, openCommunityProfile } = useApp();
  const { community, selectedLanguage } = usePresentation();
  const [posts, setPosts] = useState<Post[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [cursor, setCursor] = useState<string | null>(null);
  const [more, setMore] = useState<'idle' | 'loading' | 'error'>('idle');
  const [revision, setRevision] = useState(0);
  const paging = useRef(false);

  useEffect(() => {
    if (!authToken) return;
    let active = true;
    setStatus('loading');
    setMore('idle');
    communityApi.favorites(authToken).then(page => {
      if (!active) return;
      setPosts(page.items);
      setCursor(page.nextCursor);
      setStatus('ready');
    }).catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [authToken, revision]);

  const loadMore = useCallback(async () => {
    if (!authToken || !cursor || paging.current) return;
    paging.current = true;
    setMore('loading');
    try {
      const page = await communityApi.favorites(authToken, { cursor });
      setPosts(rows => [...rows, ...page.items.filter(post => !rows.some(row => row.id === post.id))]);
      setCursor(page.nextCursor);
      setMore('idle');
    } catch (error) {
      // The list moved on the server since the last page: read it again from the top.
      if (error instanceof ApiResponseError && error.message === 'COMMUNITY_PAGE_INVALID') setRevision(value => value + 1);
      else setMore('error');
    } finally { paging.current = false; }
  }, [authToken, cursor]);

  async function like(post: Post, liked: boolean) {
    if (!authToken) return;
    const updated = await communityApi.like(authToken, post.id, liked);
    setPosts(rows => rows.map(row => row.id === updated.id ? { ...row, ...updated } : row));
  }

  return <section className="mx-auto min-h-dvh max-w-2xl">
    <PageHeader sticky title={community.favorites} onBack={handleBack} />
    {status === 'loading' && !posts.length ? (
      <p role="status" className="px-4 py-8 text-center text-sm text-ink-2">{community.loading}</p>
    ) : status === 'error' ? (
      <div role="status" className="space-y-2 px-4 py-8 text-center text-sm">
        <p>{community.loadError}</p>
        <button type="button" onClick={() => setRevision(value => value + 1)} className="min-h-11 rounded-xl px-3 font-semibold text-brand-ink">{community.retry}</button>
      </div>
    ) : posts.length ? (
      <div className="divide-y divide-line">
        {posts.map(post => (
          <CommunityPostCard key={post.id} post={post} mine={authUser?.id === post.userId} language={selectedLanguage} copy={community}
            onOpen={() => navigateTo('POST_DETAIL', { post })} onProfile={() => openCommunityProfile(post.userId)}
            onLike={liked => like(post, liked)} />
        ))}
        {cursor && <NextPageSentinel status={more} copy={community} onLoad={() => void loadMore()} />}
      </div>
    ) : (
      <div className="mx-auto max-w-lg px-7 py-14 text-center">
        <h2 className="text-base font-bold">{community.favoritesEmpty}</h2>
        <p className="mx-auto mt-1 max-w-xs text-sm leading-relaxed text-ink-2">{community.favoritesHint}</p>
      </div>
    )}
  </section>;
}
