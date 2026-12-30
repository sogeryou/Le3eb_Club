import { communityCommentLimit, communityImageTypes, communityMaxImageBytes, communityMaxImages, communityMaxTotalBytes, communityPostLimit } from '../../../shared/community';
import type { Post, PostComment } from '../../../shared/types';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

export type Feed = 'latest' | 'hot' | 'following';
export const feeds: readonly Feed[] = ['latest', 'hot', 'following'];
export const postsPath = '/api/community/posts';
export const pageSize = 20;
export type PostPage = { items: Post[]; nextCursor?: string | null };
export type PickedFile = { uri: string; type: string; size: number };

export const feedPath = (feed: Feed, cursor?: string) =>
  `${postsPath}?feed=${feed}&limit=${pageSize}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`;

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
  COMMUNITY_COMMENT_INVALID: 'mobile.invalid', COMMUNITY_REPORT_INVALID: 'mobile.invalid',
};
export const communityError = (failure: unknown): MobileMessageKey => errors[failure instanceof Error ? failure.message : ''] ?? 'mobile.error';
