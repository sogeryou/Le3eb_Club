import { apiUrl, readJsonResponse } from '@shared/apiClient';
import type { Post } from '@shared/types';

const path = '/api/community/posts';

async function request<T>(token: string, suffix = '', method = 'GET', body?: FormData | object) {
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  if (body && !(body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch(apiUrl(path + suffix), {
    method, headers, body: body instanceof FormData ? body : body && JSON.stringify(body),
  });
  if (response.status === 204) return undefined as T;
  return readJsonResponse<T>(response);
}

/** Which feed of the community tab: the server sorts Hot by visible likes plus comments. */
export type CommunityFeed = 'latest' | 'hot' | 'following';
/** One page of posts, newest or hottest first; `nextCursor` is null on the last page. */
export type CommunityPage = { items: Post[]; nextCursor: string | null };
/** Page filters. A cursor the server no longer knows fails with COMMUNITY_PAGE_INVALID: start again from the first page. */
export type CommunityPageQuery = { feed?: CommunityFeed; gameId?: string; q?: string; limit?: number; cursor?: string };

function pageQuery(query: CommunityPageQuery) {
  const params = new URLSearchParams();
  if (query.feed) params.set('feed', query.feed);
  if (query.gameId) params.set('gameId', query.gameId);
  if (query.q?.trim()) params.set('q', query.q.trim());
  params.set('limit', String(query.limit ?? 20));
  if (query.cursor) params.set('cursor', query.cursor);
  return '?' + params;
}

export const communityApi = {
  list: (token: string, query?: {feed?: string; author?: string}) =>
    request<Post[]>(token, query ? '?' + new URLSearchParams(query) : ''),
  page: (token: string, query: CommunityPageQuery) => request<CommunityPage>(token, pageQuery(query)),
  /** The signed-in user's own favourites, newest post first. */
  favorites: async (token: string, query: Pick<CommunityPageQuery, 'limit' | 'cursor'> = {}) => {
    const response = await fetch(apiUrl('/api/community/favorites' + pageQuery(query)), { headers: { Authorization: `Bearer ${token}` } });
    return readJsonResponse<CommunityPage>(response);
  },
  favorite: (token: string, id: string, favorited: boolean) =>
    request<{ id: string; isFavorited: boolean }>(token, '/' + encodeURIComponent(id) + '/favorite', 'PUT', { favorited }),
  /** A link to the post relative to the site, e.g. `/?postId=…`; it grants no access by itself. */
  share: (token: string, id: string) => request<{ url: string }>(token, '/' + encodeURIComponent(id) + '/share'),
  remove: (token: string, id: string) => request<void>(token, '/' + encodeURIComponent(id), 'DELETE'),
  detail: (token: string, id: string) => request<Post>(token, '/' + encodeURIComponent(id)),
  publish(token: string, clientId: string, content: string, gameId: string | null, images: File[]) {
    const body = new FormData();
    body.set('metadata', JSON.stringify({ clientId, content, gameId }));
    images.forEach(image => body.append('images', image));
    return request<Post>(token, '', 'POST', body);
  },
  like: (token: string, id: string, liked: boolean) => request<Post>(token, '/' + encodeURIComponent(id) + '/like', 'PUT', { liked }),
  removeComment: (token: string, postId: string, commentId: string) =>
    request<Post>(token, '/' + encodeURIComponent(postId) + '/comments/' + encodeURIComponent(commentId), 'DELETE'),
  likeComment: (token: string, postId: string, commentId: string, liked: boolean) =>
    request<Post>(token, '/' + encodeURIComponent(postId) + '/comments/' + encodeURIComponent(commentId) + '/like', 'PUT', { liked }),
  comment: (token: string, id: string, clientId: string, content: string, replyToId?: string) =>
    request<Post>(token, '/' + encodeURIComponent(id) + '/comments', 'POST', { clientId, content, replyToId }),
};
