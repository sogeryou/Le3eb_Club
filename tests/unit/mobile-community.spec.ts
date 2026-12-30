import { describe, expect, it } from 'vitest';
import { canAddImage, commentReady, communityError, feedPath, flatComments, postProblem, reportable } from '../../mobile/src/lib/community';
import type { PostComment } from '../../shared/types';

const jpg = (size = 1000) => ({ type: 'image/jpeg', size });
const comment = (id: string, replies: PostComment[] = []): PostComment => ({ id, userId: 'u', userName: 'U', userAvatar: '', content: id, likes: 0, timestamp: 1, replies });

describe('community', () => {
  it('builds the feed address with a page size and an escaped cursor', () => {
    expect(feedPath('hot')).toBe('/api/community/posts?feed=hot&limit=20');
    expect(feedPath('latest', 'a.1')).toBe('/api/community/posts?feed=latest&limit=20&cursor=a.1');
  });
  it('needs text or an image, within the server limits', () => {
    expect(postProblem('  ', [])).toBe('mobile.postInvalid');
    expect(postProblem('hello', [])).toBeUndefined();
    expect(postProblem('', [jpg()])).toBeUndefined();
    expect(postProblem('x'.repeat(2001), [])).toBe('mobile.invalid');
    expect(postProblem('', [{ type: 'image/gif', size: 10 }])).toBe('mobile.postLimits');
    expect(postProblem('', [jpg(5 * 1024 * 1024 + 1)])).toBe('mobile.postLimits');
    expect(postProblem('', Array.from({ length: 10 }, () => jpg()))).toBe('mobile.postLimits');
    expect(postProblem('', Array.from({ length: 7 }, () => jpg(5 * 1024 * 1024)))).toBe('mobile.postLimits');
    expect(canAddImage(8)).toBe(true);
    expect(canAddImage(9)).toBe(false);
  });
  it('accepts a comment of 1–500 characters', () => {
    expect(commentReady(' ')).toBe(false);
    expect(commentReady('ok')).toBe(true);
    expect(commentReady('x'.repeat(501))).toBe(false);
  });
  it('lists replies right under their comment', () => {
    expect(flatComments({ commentsList: [comment('a', [comment('a1'), comment('a2')]), comment('b')] }).map(row => [row.id, row.reply]))
      .toEqual([['a', false], ['a1', true], ['a2', true], ['b', false]]);
    expect(flatComments({})).toEqual([]);
  });
  it('lets a user report only other people’s visible content', () => {
    expect(reportable({ userId: 'other' }, 'me')).toBe(true);
    expect(reportable({ userId: 'me' }, 'me')).toBe(false);
    expect(reportable({ userId: 'other', accountDeleted: true }, 'me')).toBe(false);
    expect(reportable({ userId: 'other', deleted: true }, 'me')).toBe(false);
    expect(reportable({ userId: 'other' }, undefined)).toBe(false);
  });
  it('explains refusals', () => {
    expect(communityError(new Error('COMMUNITY_RESTRICTED'))).toBe('mobile.communityRestricted');
    expect(communityError(new Error('CONTENT_TAKEN_DOWN'))).toBe('mobile.contentRemoved');
    expect(communityError(new Error('x'))).toBe('mobile.error');
  });
});
