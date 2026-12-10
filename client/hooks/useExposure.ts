import { useCallback, useEffect, useRef } from 'react';
import { apiUrl } from '@shared/apiClient';

type Placement = { companionId: string; surface: 'home'; position: number };
type HomeEvent = Placement & ({ type: 'impression' } | { type: 'click'; action: 'profile' | 'book' });

export function useExposureBatch(token: string | null, viewerId?: string) {
  const queue = useRef<HomeEvent[]>([]);
  const seen = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (!token || !queue.current.length) return;
    const events = queue.current.splice(0);
    void fetch(apiUrl('/api/exposure/batch'), {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ events }), keepalive: true,
    }).catch(() => { /* Exposure delivery never blocks opening a profile or booking. */ });
  }, [token]);

  useEffect(() => {
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      flush();
    };
  }, [flush]);

  const enqueue = useCallback((event: HomeEvent) => {
    if (!token || !viewerId) return;
    if (event.type === 'impression') {
      const key = JSON.stringify(['home-companion-impression', viewerId, event.companionId]);
      if (seen.current.has(key)) return;
      seen.current.add(key);
      try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, '1');
      } catch { /* Keep in-memory deduplication when storage is unavailable. */ }
    }
    queue.current.push(event);
    if (queue.current.length >= 50) flush();
    else timer.current ??= setTimeout(flush, 700);
  }, [token, viewerId, flush]);

  const observeImpression = useCallback((companionId: string, position: number, element: Element | null) => {
    if (!element || !token || typeof IntersectionObserver === 'undefined') return;
    let inView = false;
    function countWhenVisible() {
      if (!inView || document.visibilityState !== 'visible') return;
      enqueue({ companionId, position, surface: 'home', type: 'impression' });
      observer.disconnect();
      document.removeEventListener('visibilitychange', countWhenVisible);
    }
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      countWhenVisible();
    }, { threshold: [0.5], rootMargin: '-72px 0px -60px' });
    observer.observe(element);
    document.addEventListener('visibilitychange', countWhenVisible);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', countWhenVisible);
    };
  }, [token, enqueue]);

  return { enqueue, observeImpression };
}
