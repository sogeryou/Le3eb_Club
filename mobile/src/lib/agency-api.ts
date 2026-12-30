import type { AgencyPage } from '../../../shared/agency';
import { newIdempotencyKey } from '../../../shared/diamondMoney';
import { api } from './runtime';

/** Every agency write carries an Idempotency-Key; pass the same key again to repeat a lost request. */
export function agencyWrite<T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: object, key = newIdempotencyKey('ag')) {
  return api.request<T>(path, { method, body: body ?? {}, headers: { 'Idempotency-Key': key } });
}
export const agencyPage = <T,>(path: string, search: Record<string, string | undefined> = {}) => {
  const query = Object.entries(search).filter(([, value]) => value).map(([name, value]) => name + '=' + encodeURIComponent(value as string)).join('&');
  return api.request<AgencyPage<T>>(path + (query ? '?' + query : ''));
};
