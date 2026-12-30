import { communityCommentLimit, communityImageTypes, communityMaxImageBytes, communityMaxImages, communityMaxTotalBytes, communityPostLimit } from '../../../shared/community';
import type { Post, PostComment } from '../../../shared/types';
import type { MobileMessageKey } from '../../../shared/mobileMessages';
import type { ContentModerationView } from '../../../shared/moderation';
import type { SocialNotification } from '../../../shared/social';

export type Feed = 'latest' | 'hot' | 'following';
export const feeds: readonly Feed[] = ['latest', 'hot', 'following'];
export const postsPath = '/api/community/posts';
export const pageSize = 20;
export type PostPage = { items: Post[]; nextCursor?: string | null };
export type PickedFile = { uri: string; type: string; size: number };

export const feedPath = (feed: Feed, cursor?: string, gameId?: string) =>
  `${postsPath}?feed=${feed}&limit=${pageSize}${gameId ? '&gameId=' + encodeURIComponent(gameId) : ''}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`;
export const favoritesPath = (cursor?: string) => `/api/community/favorites?limit=${pageSize}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`;

/** The public link for a post: the configured website plus the path the server gives. Anything else is refused. */
export function shareLink(webHome: string, path: string): string | undefined {
  if (!/^\/\?postId=[A-Za-z0-9_%.~-]+$/.test(path)) return undefined;
  return webHome.replace(/\/+$/, '') + path;
}

/** What the author of removed content sees: one appeal per removal, then its result. */
export function moderationState(view: ContentModerationView | undefined) {
  if (!view) return undefined;
  const removed = view.status === 'TAKEN_DOWN';
  return { removed, restored: view.status === 'RESTORED', canAppeal: removed && !view.appeal, appeal: view.appeal };
}
export const appealLimit = 1000;
export const appealReady = (reason: string) => { const text = reason.trim(); return text.length > 0 && text.length <= appealLimit; };
/** These answers mean the appeal state changed elsewhere: show the fresh state instead of an error. */
export const appealStale = (failure: unknown) => /^(APPEAL_ALREADY_PENDING|APPEAL_ALREADY_DECIDED|CONTENT_NOT_TAKEN_DOWN|MODERATION_TARGET_NOT_FOUND)$/.test(failure instanceof Error ? failure.message : '');

/** Where a social notification leads. A follower who is a companion opens their page; the app has no page for other accounts, so those open the people list. */
export function socialTarget(event: Pick<SocialNotification, 'kind' | 'actor' | 'postId'>) {
  if (!event.actor) return undefined;
  if (event.kind === 'FOLLOW') return event.actor.companionId ? { pathname: '/companion/[id]' as const, params: { id: event.actor.companionId } } : '/people' as const;
  return event.postId ? { pathname: '/community/[id]' as const, params: { id: event.postId } } : undefined;
}

/** Why a post cannot be sent yet, or undefined when it can. */
export function postProblem(content: string, images: Pick<PickedFile, 'type' | 'size'>[]): MobileMessageKey | undefined {
  const text = content.trim();
  if (!text && !images.length) return 'mobile.postInvalid';
  if (text.length > communityPostLimit) return 'mobile.invalid';
  if (images.length > communityMaxImages || images.some(image => !(communityImageTypes as readonly string[]).includes(image.type) || image.size > communityMaxImageBytes)
    || images.reduce((sum, image) => sum + image.size, 0) > communityMaxTotalBytes) return 'mobile.postLimits';
  return undefined;
}
export const canAddImage = (count: number) => count < communityMaxImages;
export const commentReady = (content: string) => { const text = content.trim(); return text.length > 0 && text.length <= communityCommentLimit; };

/** Top-level comments followed by their replies, in the order the server sends them. */
export function flatComments(post: Pick<Post, 'commentsList'>): (PostComment & { reply: boolean })[] {
  return (post.commentsList ?? []).flatMap(comment => [{ ...comment, reply: false }, ...(comment.replies ?? []).map(reply => ({ ...reply, reply: true }))]);
}

/** A post or comment the viewer may report: someone else's, still shown. */
export const reportable = (item: { userId: string; accountDeleted?: boolean; deleted?: boolean }, viewerId?: string) =>
  Boolean(viewerId) && item.userId !== viewerId && !item.accountDeleted && !item.deleted;

const errors: Record<string, MobileMessageKey> = {
  COMMUNITY_RESTRICTED: 'mobile.communityRestricted', COMMUNITY_NOT_FOUND: 'mobile.postGone', COMMUNITY_COMMENT_NOT_FOUND: 'mobile.postGone', COMMUNITY_DELETED: 'mobile.postGone',
  CONTENT_TAKEN_DOWN: 'mobile.contentRemoved', COMMUNITY_IMAGE_INVALID: 'mobile.postLimits', COMMUNITY_POST_INVALID: 'mobile.postInvalid',
  COMMUNITY_COMMENT_INVALID: 'mobile.invalid', COMMUNITY_FAVORITE_INVALID: 'mobile.invalid', MOBILE_WEB_UNAVAILABLE: 'mobile.shareFailed', COMMUNITY_REPORT_INVALID: 'mobile.invalid',
};
export const communityError = (failure: unknown): MobileMessageKey => errors[failure instanceof Error ? failure.message : ''] ?? 'mobile.error';

/** Removed for a rule violation and not restored. Restored content behaves like any other. */
export const takenDown = (item: { moderation?: ContentModerationView }) => item.moderation?.status === 'TAKEN_DOWN';
