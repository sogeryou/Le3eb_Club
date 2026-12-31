import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useRef, useState } from 'react';
import { apiUrl, readJsonResponse } from '@shared/apiClient';
import { GAME_CATALOG } from '@shared/games';
import type { BannerTarget, PublicBanner } from '@shared/homeBanners';
import { useApp } from '../app/AppContext';
import { toEPal } from '../app/companionDiscovery';
import { businessApi } from '../services/businessApi';

/** Space between two slides, in px (matches gap-2.5 on the track). */
const SLIDE_GAP = 10;

export function HomeBanners({ refreshKey }: { refreshKey: number }) {
  const localizeStatic = useSourceCopy();
  const { authToken, authUser, locale, GAMES, navigateTo, setSelectedCategory, notify } = useApp();
  const ar = locale === 'ar';
  const [banners, setBanners] = useState<PublicBanner[]>([]);
  const [index, setIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<ReadonlySet<string>>(new Set());
  const track = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController>(undefined);
  // Signed in, the list and its pictures are read with the session, so they are those of the account's own region.
  // Pictures are then held in memory, keyed by their address; nothing is kept from one account to the next.
  const [pictures, setPictures] = useState<Readonly<Record<string, string>>>({});
  const accountId = authUser?.id ?? '';
  const session = useRef(authToken);
  session.current = authToken;
  const shownFor = useRef(accountId);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const held = new Map<string, string>();
    if (shownFor.current !== accountId) {
      shownFor.current = accountId;
      setBanners([]);
      setPictures({});
    }
    const load = async () => {
      try {
        const token = session.current;
        const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
        const response = await fetch(apiUrl('/api/home/banners'), { signal: controller.signal, cache: 'no-store', headers });
        const rows = await readJsonResponse<PublicBanner[]>(response);
        if (headers) {
          await Promise.all(rows.filter(row => !held.has(row.imageUrl)).map(async row => {
            try {
              const picture = await fetch(apiUrl(row.imageUrl), { signal: controller.signal, cache: 'no-store', headers });
              if (!picture.ok || !(picture.headers.get('content-type') ?? '').startsWith('image/')) return;
              const blob = await picture.blob();
              if (!controller.signal.aborted) held.set(row.imageUrl, URL.createObjectURL(blob));
            } catch { /* A banner whose picture cannot be read is left out, as before. */ }
          }));
          if (controller.signal.aborted) return;
          setPictures(Object.fromEntries(held));
        }
        if (!controller.signal.aborted) setBanners(rows);
      } catch {
        // Banner availability should never block the rest of the home page.
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 30_000);
      }
    };
    void load();
    return () => {
      controller.abort();
      pending.current?.abort();
      clearTimeout(timer);
      for (const url of held.values()) URL.revokeObjectURL(url);
    };
  }, [refreshKey, accountId]);

  useEffect(() => {
    const endTimes = banners.flatMap(banner => banner.endsAt === null ? [] : [banner.endsAt]);
    if (!endTimes.length) return;
    const delay = Math.max(0, Math.min(...endTimes) - Date.now());
    const timer = setTimeout(() => {
      setBanners(rows => rows.filter(row => row.endsAt === null || row.endsAt > Date.now()));
    }, Math.min(delay, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [banners]);

  const pictureOf = (row: PublicBanner) => accountId ? pictures[row.imageUrl] : apiUrl(row.imageUrl);
  const slides = banners.filter(row => !failedImages.has(row.imageUrl) && pictureOf(row));
  const count = slides.length;
  const activeIndex = count ? Math.min(index, count - 1) : 0;
  const drag = useRef<{ x: number; left: number; id: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [paused, setPaused] = useState(false);

  // One step is a slide plus the gap to the next one (the next slide peeks in at the edge).
  // The track's own direction (RTL or LTR) decides the scroll sign.
  const stepOf = (element: HTMLDivElement) => {
    const slide = element.firstElementChild as HTMLElement | null;
    return slide ? slide.offsetWidth + SLIDE_GAP : element.clientWidth;
  };
  const offsetOf = (element: HTMLDivElement, slide: number) => (ar ? -1 : 1) * slide * stepOf(element);
  const slideAt = (element: HTMLDivElement) => stepOf(element)
    ? Math.round(Math.abs(element.scrollLeft) / stepOf(element)) : 0;

  // After settling on the trailing copy, silently return to the real first banner.
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settle.current), []);
  function returnToFirst(element: HTMLDivElement) {
    element.style.scrollSnapType = 'none';
    element.scrollTo({ left: 0, behavior: 'instant' });
    element.style.scrollSnapType = '';
  }

  function selectSlide(next: number) {
    const element = track.current;
    if (!element) return;
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    if (count > 1 && slideAt(element) >= count) {
      // The trailing copy of the first banner is on screen or gliding in.
      if (next % count === 0) {
        // The first banner was chosen: finish on its copy; the pending return swaps in the real one.
        element.scrollTo({ left: offsetOf(element, count), behavior });
        return;
      }
      // Another banner was chosen. The pending return would fire during this scroll, cancel it and
      // leave the first banner showing, so it is done now, before the scroll starts.
      clearTimeout(settle.current);
      if (Math.abs(element.scrollLeft) >= count * stepOf(element) - 1) returnToFirst(element);
      next %= count;
    }
    element.scrollTo({ left: offsetOf(element, next), behavior });
  }

  // Auto-advance about every 4 seconds. The last position is a copy of the first
  // banner, so the carousel keeps moving forward and loops without a jump back.
  useEffect(() => {
    if (count < 2 || paused || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      const element = track.current;
      if (!element || document.hidden || drag.current) return;
      selectSlide(slideAt(element) + 1);
    }, 4_000);
    return () => clearInterval(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- selectSlide only reads refs and the locale
  }, [count, paused, ar]);

  function onTrackScroll(element: HTMLDivElement) {
    const position = slideAt(element);
    setIndex(count ? position % count : 0);
    clearTimeout(settle.current);
    if (position >= count && count > 1) {
      settle.current = setTimeout(() => {
        if (drag.current || slideAt(element) < count) return;
        returnToFirst(element);
      }, 160);
    }
  }

  if (count === 0) return null;

  async function openTarget(target: Exclude<BannerTarget, { type: 'none' }>) {
    pending.current?.abort();
    if (target.type === 'category') {
      setSelectedCategory(target.id);
      navigateTo('CATEGORY_SERVICES');
      return;
    }
    if (target.type === 'game') {
      const game = GAMES.find(row => row.id === target.id) ?? GAME_CATALOG.find(row => row.id === target.id);
      if (game) navigateTo('GAME_DETAIL', game);
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    try {
      const companion = toEPal(await businessApi.getCompanion(target.id, authToken ?? undefined));
      if (!controller.signal.aborted) navigateTo('PROFILE', companion, { companionDetailLoaded: true });
    } catch {
      if (!controller.signal.aborted) notify(localizeStatic("This companion is unavailable.", "هذا الرفيق غير متاح."));
    }
  }

  const renderSlide = (banner: PublicBanner, slideIndex: number, copy = false) => {
    const target = banner.target;
    const image = (
      <img
        src={pictureOf(banner)}
        alt={copy ? '' : banner.title}
        decoding="async"
        draggable={false}
        className="size-full object-cover"
        onError={() => setFailedImages(previous => new Set(previous).add(banner.imageUrl))}
      />
    );
    return (
      <div key={copy ? 'loop-copy' : banner.id} aria-hidden={copy || undefined}
        className="aspect-[328/177] max-h-[280px] w-full shrink-0 snap-start overflow-hidden rounded-[21px] bg-surface-1 sm:aspect-[4/1]">
        {target.type === 'none' ? image : (
          <button
            type="button"
            className="block size-full rounded-[21px] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-brand-ink"
            tabIndex={!copy && slideIndex === activeIndex ? 0 : -1}
            onClick={() => void openTarget(target)}
          >
            {image}
          </button>
        )}
      </div>
    );
  };

  return (
    <section aria-label={localizeStatic("Home banners", "عروض الصفحة الرئيسية")} aria-roledescription="carousel" className="relative"
      onPointerEnter={event => { if (event.pointerType === 'mouse') setPaused(true); }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') setPaused(false); }}
      onFocusCapture={event => { if (event.target.matches(':focus-visible')) setPaused(true); }}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={() => setPaused(true)} onTouchEnd={() => setPaused(false)} onTouchCancel={() => setPaused(false)}>
      <div
        ref={track}
        dir={ar ? 'rtl' : 'ltr'}
        data-banner-track
        onScroll={({ currentTarget }) => onTrackScroll(currentTarget)}
        onPointerDown={event => {
          if (event.pointerType !== 'mouse' || event.button !== 0 || count < 2) return;
          drag.current = { x: event.clientX, left: event.currentTarget.scrollLeft, id: event.pointerId, moved: false };
        }}
        onPointerMove={event => {
          const state = drag.current;
          if (!state) return;
          const dx = event.clientX - state.x;
          if (!state.moved && Math.abs(dx) > 4) {
            state.moved = true;
            event.currentTarget.style.scrollSnapType = 'none';
            event.currentTarget.setPointerCapture(state.id);
          }
          if (state.moved) event.currentTarget.scrollLeft = state.left - dx;
        }}
        onPointerUp={event => endDrag(event.currentTarget, event.clientX)}
        onPointerCancel={event => endDrag(event.currentTarget, event.clientX)}
        onClickCapture={event => {
          if (!suppressClick.current) return;
          suppressClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
        className={`-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto px-4 no-scrollbar select-none ${count > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
      >
        {slides.map((banner, slideIndex) => renderSlide(banner, slideIndex))}
        {count > 1 && renderSlide(slides[0], count, true)}
      </div>
      {count > 1 && (
        <div className="-mb-[19px] -mt-[9px] flex justify-center">
          {slides.map((banner, slideIndex) => (
            <button
              key={banner.id}
              type="button"
              aria-label={banner.title}
              aria-current={slideIndex === activeIndex ? 'true' : undefined}
              onClick={() => selectSlide(slideIndex)}
              className="grid h-11 place-items-center px-[2.5px]"
            >
              <span aria-hidden="true" className={`h-1.5 rounded-full transition-all duration-300 ${slideIndex === activeIndex ? 'w-[18px] bg-brand' : 'w-1.5 bg-surface-3'}`} />
            </button>
          ))}
        </div>
      )}
    </section>
  );

  function endDrag(element: HTMLDivElement, clientX: number) {
    const state = drag.current;
    if (!state) return;
    drag.current = null;
    element.style.scrollSnapType = '';
    if (!state.moved) return;
    suppressClick.current = true;
    setTimeout(() => { suppressClick.current = false; }, 0);
    const dx = clientX - state.x;
    const from = stepOf(element) ? Math.round(Math.abs(state.left) / stepOf(element)) : 0;
    // Dragging against the reading direction moves forward: left in LTR, right in RTL.
    const step = Math.abs(dx) > 40 ? ((ar ? dx > 0 : dx < 0) ? 1 : -1) : 0;
    selectSlide(Math.max(0, Math.min(count, from + step)));
  }
}
