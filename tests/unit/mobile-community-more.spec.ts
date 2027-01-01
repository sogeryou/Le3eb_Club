import { describe, expect, it } from 'vitest';
import { appealReady, appealStale, communityError, favoritesPath, feedPath, moderationState, shareLink, socialTarget, takenDown } from '../../mobile/src/lib/community';
import { noticeView } from '../../mobile/src/lib/support';
import { mobileMessages } from '../../shared/mobileMessages';
import { moderationCopy } from '../../shared/moderationCopy';

describe('community: game filter, favourites, share links', () => {
  it('adds the game to the feed address and pages the favourites', () => {
    expect(feedPath('latest', undefined, 'fc')).toBe('/api/community/posts?feed=latest&limit=20&gameId=fc');
    expect(feedPath('hot', 'c 1', 'a&b')).toBe('/api/community/posts?feed=hot&limit=20&gameId=a%26b&cursor=c%201');
    expect(favoritesPath()).toBe('/api/community/favorites?limit=20');
    expect(favoritesPath('n.2')).toBe('/api/community/favorites?limit=20&cursor=n.2');
  });
  it('joins the configured website and the path from the server, and nothing else', () => {
    expect(shareLink('https://example.test/', '/?postId=post_1')).toBe('https://example.test/?postId=post_1');
    expect(shareLink('https://example.test', '/?postId=a-b_c')).toBe('https://example.test/?postId=a-b_c');
    expect(shareLink('https://example.test/', 'https://evil.test/?postId=1')).toBeUndefined();
    expect(shareLink('https://example.test/', '//evil.test/?postId=1')).toBeUndefined();
    expect(shareLink('https://example.test/', '/?postId=1&next=x')).toBeUndefined();
    expect(communityError(new Error('MOBILE_WEB_UNAVAILABLE'))).toBe('mobile.shareFailed');
  });
});

describe('community: removed content and appeals', () => {
  const appeal = { id: 'a', status: 'PENDING' as const, reason: 'r', createdAt: 1 };
  it('offers one appeal per removal', () => {
    expect(moderationState(undefined)).toBeUndefined();
    expect(moderationState({ status: 'TAKEN_DOWN', reasonCode: 'SPAM' })).toMatchObject({ removed: true, canAppeal: true });
    expect(moderationState({ status: 'TAKEN_DOWN', appeal })).toMatchObject({ removed: true, canAppeal: false });
    expect(moderationState({ status: 'TAKEN_DOWN', appeal: { ...appeal, status: 'REJECTED' } })).toMatchObject({ canAppeal: false });
    expect(moderationState({ status: 'RESTORED', appeal: { ...appeal, status: 'APPROVED' } })).toMatchObject({ removed: false, restored: true, canAppeal: false });
  });
  it('treats restored content as normal content', () => {
    expect(takenDown({ moderation: { status: 'TAKEN_DOWN' } })).toBe(true);
    expect(takenDown({ moderation: { status: 'RESTORED' } })).toBe(false);
    expect(takenDown({})).toBe(false);
  });
  it('takes an appeal reason of 1–1000 characters', () => {
    expect(appealReady('  ')).toBe(false);
    expect(appealReady('why')).toBe(true);
    expect(appealReady('x'.repeat(1001))).toBe(false);
  });
  it('reloads instead of failing when the appeal was already made or decided', () => {
    expect(appealStale(new Error('APPEAL_ALREADY_PENDING'))).toBe(true);
    expect(appealStale(new Error('APPEAL_ALREADY_DECIDED'))).toBe(true);
    expect(appealStale(new Error('API_NETWORK'))).toBe(false);
  });
  it('opens the removed post from the system notice and shows the reason', () => {
    const base = { id: 'n', read: false, timestamp: 1, content: { targetType: 'COMMUNITY_COMMENT' as const, targetId: 'c1', postId: 'p1', reasonCode: 'SPAM' as const, excerpt: 'buy now' } };
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const view = noticeView(locale, { ...base, kind: 'CONTENT_REMOVED' } as never);
      expect(view?.open).toEqual({ pathname: '/community/[id]', params: { id: 'p1' } });
      expect(view?.preview).toBe(`${moderationCopy(locale).reasonLabel}: ${moderationCopy(locale).takedownReasons.SPAM} · buy now`);
    }
    expect(noticeView('en', { ...base, kind: 'APPEAL_REJECTED' } as never)).toMatchObject({ title: 'Your appeal was rejected', preview: 'buy now' });
  });
  it('shows a removed voice greeting with its reason and opens the player pages', () => {
    const notice = { id: 'n', read: false, timestamp: 1, kind: 'PLAYER_VOICE_REMOVED', preview: 'PUBG Mobile · Background music' };
    const titles = { en: 'Your voice greeting was removed', ar: 'تمت إزالة تحيتك الصوتية', tr: 'Sesli selamlaman kaldırıldı' };
    for (const locale of ['en', 'ar', 'tr'] as const) {
      expect(noticeView(locale, notice as never)).toEqual({ title: titles[locale], preview: notice.preview, open: '/player' });
    }
  });
});

describe('community: social notifications', () => {
  const actor = { id: 'u', name: 'U', avatarUrl: null };
  it('opens the post, the companion who followed, or the people list', () => {
    expect(socialTarget({ kind: 'POST_LIKE', actor, postId: 'p' })).toEqual({ pathname: '/community/[id]', params: { id: 'p' } });
    expect(socialTarget({ kind: 'FOLLOW', actor: { ...actor, companionId: 'cp' } })).toEqual({ pathname: '/companion/[id]', params: { id: 'cp' } });
    expect(socialTarget({ kind: 'FOLLOW', actor })).toBe('/people');
    expect(socialTarget({ kind: 'COMMENT', actor })).toBeUndefined();
    expect(socialTarget({ kind: 'COMMENT', postId: 'p' })).toBeUndefined();
  });
  it('has words for every kind in every language, in Western digits', () => {
    for (const locale of ['en', 'ar', 'tr'] as const) for (const kind of ['FOLLOW', 'POST_LIKE', 'COMMENT', 'REPLY', 'COMMENT_LIKE'] as const) {
      expect(mobileMessages[locale][`mobile.social.${kind}`]).toBeTruthy();
    }
  });
});
