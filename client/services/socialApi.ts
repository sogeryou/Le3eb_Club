import { apiUrl, readJsonResponse } from '@shared/apiClient';
import type { CommunityReport, CommunityReportReason, RelationshipAction, RelationshipSnapshot, SocialNotification, SocialPerson } from '@shared/social';

async function request<T>(token: string, path: string, method = 'GET', body?: object) {
  const headers = new Headers({ Authorization: 'Bearer ' + token });
  if (body) headers.set('Content-Type', 'application/json');
  const response = await fetch(apiUrl(path), { method, headers, body: body && JSON.stringify(body) });
  if (response.status === 204) return undefined as T;
  return readJsonResponse<T>(response);
}
const community = '/api/community';
const postPath = (id: string) => community + '/posts/' + encodeURIComponent(id);

export const socialApi = {
  relationships: (token: string) => request<RelationshipSnapshot>(token, '/api/relationships'),
  change: (token: string, userId: string, action: RelationshipAction) =>
    request<RelationshipSnapshot>(token, '/api/relationships', 'PUT', { userId, action }),
  person: (token: string, id: string) =>
    request<SocialPerson & { followers: number; following: number }>(token, community + '/people/' + encodeURIComponent(id)),
  notifications: (token: string) => request<SocialNotification[]>(token, community + '/notifications'),
  markRead: (token: string, id?: string) => request<void>(token, community + '/notifications/read', 'PUT', id ? {id} : {}),
  reports: (token: string) => request<CommunityReport[]>(token, community + '/reports'),
  report: (token: string, postId: string, reason: CommunityReportReason, details: string, commentId?: string) =>
    request<CommunityReport>(token, postPath(postId) + (commentId ? '/comments/' + encodeURIComponent(commentId) : '') + '/report',
      'POST', { reason, details }),
};
