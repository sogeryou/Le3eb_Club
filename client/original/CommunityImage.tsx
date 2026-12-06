import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { apiUrl } from '@shared/apiClient';
import { useApp } from '../app/AppContext';
import { ResilientImage } from '../components/ResilientImage';

export function CommunityImage({ src, alt = '', ...props }: ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  const { authToken } = useApp();
  const [loaded, setLoaded] = useState<{ src: string; token: string; url: string }>();
  const privateMedia = /^\/api\/community\/posts\/[^/]+\/images\/[^/]+$/.test(src);
  useEffect(() => {
    if (!privateMedia || !authToken) return;
    const controller = new AbortController();
    let url: string | undefined;
    void fetch(apiUrl(src), {
      headers: { Authorization: 'Bearer ' + authToken },
      signal: controller.signal,
    }).then(async response => {
      if (!response.ok) return;
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setLoaded({ src, token: authToken, url });
    }).catch(() => {});
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [src, authToken, privateMedia]);
  if (!privateMedia) return <ResilientImage src={src} alt={alt} {...props} />;
  if (!loaded || loaded.src !== src || loaded.token !== authToken) return null;
  return <img src={loaded.url} alt={alt} {...props} />;
}
