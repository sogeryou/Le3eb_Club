import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { apiUrl } from '@shared/apiClient';
import { useApp } from '../app/AppContext';

export function TicketAttachmentImage({
  src,
  alt = '',
  fallbackText,
  onClick,
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & {
  src: string;
  fallbackText?: string;
}) {
  const { authToken } = useApp();
  const [loaded, setLoaded] = useState<{ src: string; token: string; url: string }>();
  const [failed, setFailed] = useState(false);
  const privateMedia = /^\/api\/tickets\/[^/]+\/attachments\/[^/]+$/.test(src);

  useEffect(() => {
    if (!privateMedia || !authToken) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setFailed(false);
    void fetch(apiUrl(src), {
      headers: { Authorization: 'Bearer ' + authToken },
      signal: controller.signal,
    }).then(async response => {
      if (!response.ok) {
        if (!controller.signal.aborted) setFailed(true);
        return;
      }
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setLoaded({ src, token: authToken, url: objectUrl });
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, authToken, privateMedia]);

  if (!privateMedia) return null;
  if (failed) {
    return (
      <div className="flex h-24 w-24 items-center justify-center rounded-xl border border-white/10 bg-white/5 px-2 text-center text-[11px] text-gray-400">
        {fallbackText || alt}
      </div>
    );
  }
  if (!loaded || loaded.src !== src || loaded.token !== authToken) {
    return <div className="h-24 w-24 animate-pulse rounded-xl border border-white/10 bg-white/5" />;
  }
  return <img src={loaded.url} alt={alt} onClick={onClick} {...props} />;
}
