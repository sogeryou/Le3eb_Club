import { apiUrl, readJsonResponse } from '@shared/apiClient';
import type { PersonalProfile, PlaylinkFields, ProfileChanges } from '@shared/personalProfile';

const path = '/api/profile/me';

async function request<T>(token: string, suffix = '', method = 'GET', body?: object): Promise<T> {
  const headers = new Headers({ Authorization: 'Bearer ' + token });
  if (body) headers.set('Content-Type', 'application/json');
  const response = await fetch(apiUrl(path + suffix), { headers, method, body: body && JSON.stringify(body) });
  if (response.status === 204) return undefined as T;
  return readJsonResponse<T>(response);
}

const linkPath = (gameId: string) => '/playlinks/' + encodeURIComponent(gameId);

export const personalProfileApi = {
  read: (token: string) => request<PersonalProfile>(token),
  save: (token: string, changes: ProfileChanges) => request<PersonalProfile>(token, '', 'PATCH', changes),
  savePlaylink: (token: string, gameId: string, fields: PlaylinkFields) =>
    request<PersonalProfile>(token, linkPath(gameId), 'PUT', fields),
  removePlaylink: (token: string, gameId: string) => request<void>(token, linkPath(gameId), 'DELETE'),
};
