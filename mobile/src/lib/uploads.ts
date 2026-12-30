import { MobileApiError, type MobileClient } from './client';

export const imageTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type UploadPurpose = 'player_cover' | 'player_game_screenshot' | 'report_attachment' | 'ticket_attachment' | 'avatar' | 'agency_cover';
export type PickedImage = { uri: string; type: string; data: Blob; size: number };
type Signed = { url: string; key: string; maxBytes: number; headers?: { 'If-None-Match'?: string } };
type Client = Pick<MobileClient, 'request' | 'origin' | 'authHeaders'>;

/** Where the bytes go: this server in local development, otherwise the storage host over https only. */
export function uploadTarget(origin: string, signed: Pick<Signed, 'url' | 'headers'>, auth: Record<string, string>): { url: string; headers: Record<string, string> } | null {
  if (signed.url.startsWith('/api/uploads/dev-put?')) return { url: origin + signed.url, headers: auth };
  if (!signed.url.startsWith('https://')) return null;
  return { url: signed.url, headers: signed.headers?.['If-None-Match'] === '*' ? { 'If-None-Match': '*' } : {} };
}

/** Asks the server for a signed address, sends the image there and returns its storage key. */
export async function signedUpload(client: Client, purpose: UploadPurpose, image: Pick<PickedImage, 'type' | 'data' | 'size'>, fetcher: typeof fetch = fetch): Promise<string> {
  if (!(imageTypes as readonly string[]).includes(image.type) || !image.size) throw new MobileApiError('UPLOAD_INVALID', 422);
  const signed = await client.request<Signed>('/api/uploads/signed', { method: 'POST', body: { purpose, mime: image.type } });
  if (image.size > signed.maxBytes) throw new MobileApiError('UPLOAD_INVALID', 422);
  const target = uploadTarget(client.origin, signed, client.authHeaders());
  if (!target) throw new MobileApiError('UPLOAD_LOCATION_INVALID');
  let response: Response;
  try {
    response = await fetcher(target.url, { method: 'PUT', body: image.data, redirect: 'error', headers: { ...target.headers, 'Content-Type': image.type }, signal: AbortSignal.timeout(60000) });
  } catch { throw new MobileApiError('API_NETWORK'); }
  if (!response.ok) throw new MobileApiError('UPLOAD_FAILED', response.status);
  return signed.key;
}
