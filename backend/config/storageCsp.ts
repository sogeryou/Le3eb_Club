/** Exact upload origins only: never allow a wildcard or an insecure production endpoint. */
export function storageConnectSources(endpoint: string | undefined, bucket: string | undefined, pathStyle: boolean): string[] {
  if (!endpoint || !URL.canParse(endpoint)) return [];
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || !/^[a-zA-Z0-9.-]+$/.test(url.hostname)) return [];
  const sources = [url.origin];
  if (!pathStyle && bucket && /^[a-z0-9][a-z0-9.-]*[a-z0-9]$/.test(bucket)) {
    url.hostname = `${bucket}.${url.hostname}`;
    sources.push(url.origin);
  }
  return sources;
}
