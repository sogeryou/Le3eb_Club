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

export const communityApi = {
  list: (token: string, query?: {feed?: string; author?: string}) =>
    request<Post[]>(token, query ? '?' + new URLSearchParams(query) : ''),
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
