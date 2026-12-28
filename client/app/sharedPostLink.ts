/**
 * A shared post link is the site address with `?postId=…`. The id is kept for this tab until the
 * user is signed in, then the post is opened (the server decides whether this user may read it).
 * The parameter is taken off the address bar so a reload does not open the post again.
 */
const storageKey = 'le3eb_shared_post';

export function captureSharedPostLink(location: Location = window.location, storage: Storage = sessionStorage) {
  const url = new URL(location.href);
  const id = url.searchParams.get('postId')?.trim();
  if (!id) return;
  storage.setItem(storageKey, id.slice(0, 128));
  url.searchParams.delete('postId');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}

/** The post a shared link asked for, once; null when there is none. */
export function takeSharedPostId(storage: Storage = sessionStorage): string | null {
  const id = storage.getItem(storageKey);
  if (id) storage.removeItem(storageKey);
  return id;
}
