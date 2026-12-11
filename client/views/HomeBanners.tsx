import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { apiUrl, readJsonResponse } from '@shared/apiClient';
import { GAME_CATALOG } from '@shared/games';
import type { BannerTarget, PublicBanner } from '@shared/homeBanners';
import { useApp } from '../app/AppContext';
import { toEPal } from '../app/companionDiscovery';
import { businessApi } from '../services/businessApi';

export function HomeBanners({ refreshKey }: { refreshKey: number }) {
  const localizeStatic = useSourceCopy();
  const { authToken, locale, GAMES, navigateTo, setSelectedCategory, notify } = useApp();
  const ar = locale === 'ar';
  const [banners, setBanners] = useState<PublicBanner[]>([]);
  const [index, setIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<ReadonlySet<string>>(new Set());
  const track = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const response = await fetch(apiUrl('/api/home/banners'), { signal: controller.signal, cache: 'no-store' });
        const rows = await readJsonResponse<PublicBanner[]>(response);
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
    };
  }, [refreshKey]);

  useEffect(() => {
    const endTimes = banners.flatMap(banner => banner.endsAt === null ? [] : [banner.endsAt]);
    if (!endTimes.length) return;
    const delay = Math.max(0, Math.min(...endTimes) - Date.now());
    const timer = setTimeout(() => {
      setBanners(rows => rows.filter(row => row.endsAt === null || row.endsAt > Date.now()));
    }, Math.min(delay, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [banners]);

  const slides = banners.filter(row => !failedImages.has(row.imageUrl));
  if (slides.length === 0) return null;
  const activeIndex = Math.min(index, slides.length - 1);

  function selectSlide(next: number) {
    const element = track.current;
    if (!element) return;
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    element.scrollTo({ left: (ar ? -1 : 1) * next * element.clientWidth, behavior });
  }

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

  return (
    <section aria-label={localizeStatic("Home banners", "عروض الصفحة الرئيسية")} className="relative">
      <div
        ref={track}
        dir={ar ? 'rtl' : 'ltr'}
        onScroll={({ currentTarget }) => {
          if (currentTarget.clientWidth) setIndex(Math.round(Math.abs(currentTarget.scrollLeft) / currentTarget.clientWidth));
        }}
        className="flex snap-x snap-mandatory overflow-x-auto rounded-2xl bg-white/5 no-scrollbar"
      >
        {slides.map((banner, slideIndex) => {
          const target = banner.target;
          const image = (
            <img
              src={apiUrl(banner.imageUrl)}
              alt={banner.title}
              decoding="async"
              className="size-full object-cover"
              onError={() => setFailedImages(previous => new Set(previous).add(banner.imageUrl))}
            />
          );
          return (
            <div key={banner.id} className="aspect-[5/2] max-h-[280px] w-full shrink-0 snap-start overflow-hidden sm:aspect-[4/1]">
              {target.type === 'none' ? image : (
                <button
                  type="button"
                  className="block size-full focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-purple-300"
                  tabIndex={slideIndex === activeIndex ? 0 : -1}
                  onClick={() => void openTarget(target)}
                >
                  {image}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {slides.length > 1 && <>
        {[
          { offset: -1, label: localizeStatic("Previous banner", "البانر السابق"), icon: ar ? ChevronRight : ChevronLeft, side: 'start-3' },
          { offset: 1, label: localizeStatic("Next banner", "البانر التالي"), icon: ar ? ChevronLeft : ChevronRight, side: 'end-3' },
        ].map(({ offset, label, icon: Icon, side }) => (
          <button
            key={offset}
            type="button"
            aria-label={label}
            disabled={activeIndex + offset < 0 || activeIndex + offset >= slides.length}
            onClick={() => selectSlide(activeIndex + offset)}
            className={`absolute top-1/2 ${side} hidden size-10 -translate-y-1/2 place-items-center rounded-full bg-black/75 text-white hover:bg-black disabled:invisible sm:grid`}
          >
            <Icon className="size-5" aria-hidden="true" />
          </button>
        ))}
        <div className="mt-1 flex flex-wrap justify-center">
          {slides.map((banner, slideIndex) => (
            <button
              key={banner.id}
              type="button"
              aria-label={banner.title}
              aria-current={slideIndex === activeIndex ? 'true' : undefined}
              onClick={() => selectSlide(slideIndex)}
              className="grid size-8 place-items-center rounded-full"
            >
              <span aria-hidden="true" className={`h-1.5 rounded-full ${slideIndex === activeIndex ? 'w-5 bg-purple-400' : 'w-1.5 bg-white/40'}`} />
            </button>
          ))}
        </div>
      </>}
    </section>
  );
}
