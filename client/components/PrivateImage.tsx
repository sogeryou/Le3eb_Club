import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { apiUrl } from '@shared/apiClient';

const fallbacks = {
  avatar: '/default-companion.svg',
  cover: '/default-cover.svg',
};

/**
 * An image that only a signed-in viewer may read (an agency cover still under review, an
 * application screenshot). It is fetched with the bearer token and shown from memory, so the
 * address never works on its own. When it cannot be read — no access, gone, offline — the
 * placeholder is shown instead; a missing picture is never an error for the page.
 *
 * Only same-origin `/api/` paths are fetched, so the token is never sent anywhere else.
 */
export function PrivateImage({ src, token, kind = 'cover', alt = '', className, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet' | 'onError'> & {
  src?: string | null;
  token?: string | null;
  kind?: keyof typeof fallbacks;
}) {
  const [loaded, setLoaded] = useState<{ src: string; token: string; url: string }>();
  const [failed, setFailed] = useState<string | null>(null);
  const readable = Boolean(src && token && /^\/api\/(?![/\\])/.test(src));

  useEffect(() => {
    if (!readable || !src || !token) return;
    const controller = new AbortController();
    let url: string | undefined;
    void fetch(apiUrl(src), { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal }).then(async response => {
      if (!response.ok || !(response.headers.get('content-type') || '').startsWith('image/')) throw new Error('unreadable');
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setLoaded({ src, token, url });
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(src);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, token, readable]);

  const current = loaded && loaded.src === src && loaded.token === token ? loaded.url : null;
  if (current) return <img {...props} alt={alt} src={current} className={className} onError={() => setFailed(src ?? null)} />;
  if (!readable || failed === src) return <img {...props} data-private-image="placeholder" alt={alt} src={fallbacks[kind]} className={className} />;
  // Still loading: the box keeps its size so the page does not jump.
  return <span {...(props as object)} data-private-image="loading" aria-hidden="true" className={`block ${className ?? ''}`} />;
}
