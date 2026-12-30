import { CountLabel } from '../i18n/count';
import { LocalizedNumber } from '../i18n/LocalizedNumber';
import { useI18n } from '../i18n/I18nProvider';
import { perServiceUnit, serviceUnitSuffix } from '../i18n/serviceUnit';
import { useSourceCopy } from '../i18n/sourceCopy';
import { ResilientImage } from '../components/ResilientImage';
import { useExposureBatch } from '../hooks/useExposure';
import React, { useRef, useEffect } from 'react';
import { Gamepad2, Star, Play } from 'lucide-react';
import { Game, EPal } from '@shared/types';
import { CoinIcon, GlassCard, WaveAnimation } from './presentationPrimitives';
import { useVoiceKey } from '../voice/voicePlayer';

/** What a card's price is charged per: "per hour" / "per match", or the short "/h" / "/match". */
const PriceUnit: React.FC<{ unit: EPal['priceUnit']; short?: boolean }> = ({ unit, short }) => {
  const { locale } = useI18n();
  return <>{short ? serviceUnitSuffix(unit, locale) : perServiceUnit(unit, locale)}</>;
};

export const EPalCard: React.FC<{
  epal: EPal;
  onProfileClick: () => void;
  onOrderClick: () => void;
  isPlaying?: boolean;
  onPlayToggle?: (e: React.MouseEvent) => void;
  badgeText?: string;
  orderLabel?: string;
}> = ({ epal, onProfileClick, onOrderClick, isPlaying, onPlayToggle, badgeText, orderLabel }) => {
  const voice = useVoiceKey(epal.voiceUrl, isPlaying, onPlayToggle);
  return (
  <GlassCard className="relative p-4 flex items-center gap-4 hover:bg-surface-1 transition-all group border-line">
    {/* Column 1: Avatar */}
    <div className="relative shrink-0">
      <div
        className="w-20 h-20 rounded-2xl overflow-hidden border border-line cursor-pointer group-hover:border-brand/50 transition-all shadow-lg"
        onClick={onProfileClick}
      >
        <ResilientImage kind="avatar"
          src={epal.avatarUrl}
          alt={epal.name}
          className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
          referrerPolicy="no-referrer"
        />
      </div>
      {/* Play Button Overlay */}
      <button
        {...voice.marks}
        onClick={(e) => {
          e.stopPropagation();
          voice.toggle(e);
        }}
        className={`absolute -bottom-1 -right-1 w-7 h-7 rounded-full flex items-center justify-center shadow-xl active:scale-90 transition-all border z-10 bg-brand border-brand/50 text-white`}
      >
        {voice.playing ? (
          <WaveAnimation color="bg-white" />
        ) : (
          <Play className="w-3 h-3 fill-current ml-0.5" />
        )}
      </button>
    </div>

    {/* Column 2: Player Info */}
    <div className="flex-1 flex flex-col gap-1 min-w-0">
      <h4
        className="font-bold text-ink text-lg leading-tight cursor-pointer hover:text-brand-ink transition-colors truncate"
        onClick={onProfileClick}
      >
        {epal.name}
      </h4>

      <div className="flex items-center gap-1">
        <Star className="w-3.5 h-3.5 text-gold fill-current" />
        <span className="text-sm text-ink font-bold">{<LocalizedNumber value={epal.rating} options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />}</span>
        <span className="text-[10px] text-ink-3 font-medium">
          (<LocalizedNumber value={epal.orderCount} options={{ notation: 'compact', maximumFractionDigits: 1 }} />)
        </span>
      </div>

      {badgeText && (
        <div className="mt-0.5 flex">
          <span className="text-[10px] font-bold text-ink-2 normal-case tracking-widest bg-surface-1 px-2 py-0.5 rounded border border-line truncate max-w-full">
            {badgeText}
          </span>
        </div>
      )}
    </div>

    {/* Column 3: Price + CTA */}
    <div className="flex flex-col items-end gap-2 shrink-0 pl-2">
      <div className="flex flex-col items-end leading-none">
        <div className="flex items-center gap-1 text-ink font-bold">
          <CoinIcon />
          <span className="text-sm">{<LocalizedNumber value={epal.price} />}</span>
        </div>
        <span className="text-[9px] text-ink-3 font-bold mt-0.5"><PriceUnit unit={epal.priceUnit} /></span>
      </div>

      <button
        onClick={onOrderClick}
        aria-label={orderLabel}
        className="size-11 shrink-0 bg-brand hover:bg-brand/90 text-white rounded-lg flex items-center justify-center transition-all active:scale-95"
      >
        <Gamepad2 className="w-4 h-4" />
      </button>
    </div>
  </GlassCard>
  );
};

type CompanionRowProps = {
  epal: EPal;
  onProfileClick: () => void;
  onOrderClick: () => void;
  isPlaying?: boolean;
  onPlayToggle?: (e: React.MouseEvent) => void;
  orderLabel: string;
};

/** Voice-preview key on the avatar corner: a 44px touch target around a small round button. */
function VoiceKey({ isPlaying, onPlayToggle, corner, url }: Pick<CompanionRowProps, 'isPlaying' | 'onPlayToggle'> & { corner: string; url?: string }) {
  const copy = useSourceCopy();
  const voice = useVoiceKey(url, isPlaying, onPlayToggle);
  return (
    <button
      type="button"
      aria-label={copy('Voice intro', 'المقدمة الصوتية')}
      {...voice.marks}
      onClick={(e) => {
        e.stopPropagation();
        voice.toggle(e);
      }}
      className={`absolute ${corner} grid size-11 place-items-center`}
    >
      <span className="grid size-6 place-items-center rounded-full bg-brand text-white ring-2 ring-canvas">
        {voice.playing ? <WaveAnimation color="bg-white" /> : <Play className="size-3 fill-current" aria-hidden="true" />}
      </span>
    </button>
  );
}

const rating = (value: number) => <LocalizedNumber value={value} options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />;

/**
 * Home list row: avatar, name, "★ rating · game", price per hour or per match and a book key. No card.
 * `orders` adds the order count in brackets after the rating (New EPals list).
 * The rating appears once there is a review. Names and games take their own text direction (dir="auto"),
 * so an overlong Latin name on an Arabic page loses its end to the ellipsis, not its beginning.
 */
export const CompanionRow: React.FC<CompanionRowProps & { game?: string; orders?: boolean }> = ({ epal, onProfileClick, onOrderClick, isPlaying, onPlayToggle, orderLabel, game, orders }) => (
  <div data-companion-row={epal.id} className="flex min-h-[4.5rem] cursor-pointer items-center gap-3 py-2.5" onClick={onProfileClick}>
    <div className="relative shrink-0">
      <ResilientImage kind="avatar" src={epal.avatarUrl} alt={epal.name}
        className="size-[52px] rounded-full object-cover" referrerPolicy="no-referrer" />
      <VoiceKey url={epal.voiceUrl} isPlaying={isPlaying} onPlayToggle={onPlayToggle} corner="-bottom-3.5 -end-3.5" />
    </div>
    <div className="min-w-0 flex-1">
      <h4 className="truncate text-base font-semibold leading-snug text-ink">
        <button type="button" dir="auto" className="max-w-full truncate align-bottom">{epal.name}</button>
      </h4>
      <p className="flex min-w-0 items-center gap-1 text-[13px] text-ink-2">
        {epal.rating > 0 && <>
          <Star className="size-3.5 shrink-0 fill-current text-gold" aria-hidden="true" />
          <span className="shrink-0">{rating(epal.rating)}</span>
          {orders && <span className="shrink-0 text-ink-3">(<LocalizedNumber value={epal.orderCount} />)</span>}
        </>}
        {game && <>{epal.rating > 0 && <span aria-hidden="true">·</span>}<span dir="auto" className="min-w-0 truncate">{game}</span></>}
      </p>
    </div>
    <div className="shrink-0 text-end leading-tight">
      <div className="flex items-center justify-end gap-1 text-base font-bold text-ink">
        <CoinIcon className="size-3.5" />
        <LocalizedNumber value={epal.price} />
      </div>
      <span className="text-xs text-ink-3"><PriceUnit unit={epal.priceUnit} /></span>
    </div>
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onOrderClick(); }}
      aria-label={orderLabel}
      className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink active:bg-brand-soft"
    >
      <Gamepad2 className="size-[18px]" aria-hidden="true" />
    </button>
  </div>
);

/**
 * Game page row: the name and its rating share one text baseline, and nothing
 * scales or shifts when the row is pressed. A name too long for the space beside the
 * price key (wider in Arabic and Turkish) runs onto a second line before it is cut.
 */
export const GameCompanionRow: React.FC<CompanionRowProps & { detail?: string; voiceUrl?: string }> = ({ epal, onProfileClick, onOrderClick, isPlaying, onPlayToggle, orderLabel, detail, voiceUrl }) => {
  return (
    <div data-companion-row={epal.id} className="flex cursor-pointer items-center gap-3 py-4" onClick={onProfileClick}>
      <div className="relative shrink-0">
        <ResilientImage kind="avatar" src={epal.avatarUrl} alt={epal.name}
          className="size-[72px] rounded-2xl object-cover" referrerPolicy="no-referrer" />
        <VoiceKey url={voiceUrl} isPlaying={isPlaying} onPlayToggle={onPlayToggle} corner="-bottom-3 -end-3" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <h4 className="min-w-0 text-[17px] font-bold leading-6 text-ink">
            <button type="button" dir="auto" className="line-clamp-2 max-w-full text-start [overflow-wrap:anywhere]">{epal.name}</button>
          </h4>
          {epal.rating > 0 && <>
            <span className="shrink-0 text-[15px] leading-6 text-gold" aria-hidden="true">★</span>
            <span className="shrink-0 text-[13px] font-semibold leading-6 text-ink-2">{rating(epal.rating)}</span>
          </>}
        </div>
        {detail && <p className="flex min-w-0 text-sm text-ink"><span dir="auto" className="min-w-0 truncate">{detail}</span></p>}
        <p className="text-[13px] text-ink-2"><LocalizedNumber value={epal.orderCount} /> <CountLabel noun="Orders" arabic="طلبات" /></p>
      </div>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onOrderClick(); }}
        aria-label={orderLabel}
        className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-surface-1 px-2.5 text-base font-bold text-ink active:bg-surface-2"
      >
        <CoinIcon className="size-3.5" />
        <LocalizedNumber value={epal.price} />
        <span className="text-xs font-semibold text-ink-3"><PriceUnit unit={epal.priceUnit} short /></span>
      </button>
    </div>
  );
};

export const HomeExposureCard: React.FC<{
  companionId: string;
  position: number;
  observe: ReturnType<typeof useExposureBatch>['observeImpression'];
  children: React.ReactNode;
}> = ({ companionId, position, observe, children }) => {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => observe(companionId, position, card.current), [companionId, position, observe]);
  return <div ref={card}>{children}</div>;
};

export const LegendEPalCard: React.FC<{
  epal: EPal;
  onProfileClick: () => void;
  isPlaying?: boolean;
  onPlayToggle?: (e: React.MouseEvent) => void;
  className?: string;
  variant?: 'overlay' | 'stacked';
}> = ({ epal, onProfileClick, isPlaying, onPlayToggle, className = "", variant = 'overlay' }) => {
  const voice = useVoiceKey(epal.voiceUrl, isPlaying, onPlayToggle);
  const displayTags = epal.tags.slice(0, 2);
  const remainingCount = epal.tags.length - 2;

  const InfoContent = () => (
    <div className="flex justify-between items-start relative">
      <div className={`flex-1 min-w-0 ${variant === 'overlay' ? 'pr-8' : ''}`}>
        <div className="flex items-center gap-1.5">
          <h4 className={`font-bold truncate ${variant === 'overlay' ? 'text-ink text-xs sm:text-sm' : 'text-ink text-sm'}`}>{epal.name}</h4>
          <div className="flex items-center gap-0.5 shrink-0 bg-black/20 px-1 py-0.5 rounded-md">
            <Star className="w-2 h-2 text-gold fill-current" />
            <span className="text-[8px] text-ink font-bold">{<LocalizedNumber value={epal.rating} options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 mt-1">
          <div className="flex gap-1 overflow-hidden">
            {displayTags.map((tag, idx) => (
              <span key={`${tag}-${idx}`} className="px-1.5 py-0.5 bg-brand-soft border border-brand/30 rounded-full text-[7px] font-bold text-brand-ink whitespace-nowrap">
                {tag}
              </span>
            ))}
            {remainingCount > 0 && (
              <span className="px-1.5 py-0.5 bg-surface-2 border border-line rounded-full text-[7px] font-bold text-ink-2 whitespace-nowrap">
                +{remainingCount}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Play Button for Overlay Variant */}
      {variant === 'overlay' && (
        <div className="absolute right-0 z-10 top-0">
          <button
            {...voice.marks}
            onClick={(e) => {
              e.stopPropagation();
              voice.toggle(e);
            }}
            className="w-8 h-8 bg-brand border border-brand/50 rounded-full flex items-center justify-center shadow-lg active:scale-90 transition-all text-white"
          >
            {voice.playing ? (
              <WaveAnimation color="bg-white" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
          </button>
        </div>
      )}
    </div>
  );

  if (variant === 'stacked') {
    return (
      <div className={`flex flex-col gap-3 ${className}`} onClick={onProfileClick}>
        <div className="relative aspect-square rounded-[32px] overflow-hidden group shadow-2xl border border-line">
          <ResilientImage kind="avatar"
            src={epal.avatarUrl}
            alt={epal.name}
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
            referrerPolicy="no-referrer"
          />
          {/* Play Button inside avatar for stacked variant */}
          <div className="absolute bottom-3 right-3 z-20">
            <button
              {...voice.marks}
              onClick={(e) => {
                e.stopPropagation();
                voice.toggle(e);
              }}
              className="w-8 h-8 bg-brand border border-brand/50 rounded-full flex items-center justify-center shadow-lg active:scale-90 transition-all text-white"
            >
              {voice.playing ? (
                <WaveAnimation color="bg-white" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current" />
              )}
            </button>
          </div>
        </div>
        <div className="px-1">
          <InfoContent />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative aspect-square rounded-[32px] overflow-hidden group cursor-pointer shadow-2xl border border-line ${className}`}
      onClick={onProfileClick}
    >
      {/* Background Image */}
      <ResilientImage kind="avatar"
        src={epal.avatarUrl}
        alt={epal.name}
        className="absolute inset-0 w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
        referrerPolicy="no-referrer"
      />

      {/* Bottom 1/4 Overlay */}
      <div className="absolute bottom-0 left-0 right-0 h-1/4 bg-black/40 backdrop-blur-xl border-t border-line p-3 flex flex-col justify-center">
        <InfoContent />
      </div>
    </div>
  );
};

export const GameGridItem: React.FC<{
  game: Game;
  isFavorite?: boolean;
  onToggleFavorite?: (e: React.MouseEvent) => void;
  addedLabel?: string;
  onClick: () => void;
}> = ({ game, isFavorite, onToggleFavorite, addedLabel, onClick }) => (
  <div className={`relative aspect-[3/4] overflow-hidden rounded-[14px] group ${addedLabel ? 'grayscale' : ''}`}>
    <button type="button" aria-label={game.name} onClick={onClick} className="absolute inset-0 text-start">
      <ResilientImage
        src={game.imageUrl}
        alt={game.name}
        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
        referrerPolicy="no-referrer"
      />
      <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/90 via-black/20 to-transparent p-2.5">
        <span className="line-clamp-2 text-[13px] font-bold leading-[1.15] text-ink"><bdi>{game.name}</bdi></span>
      </div>

      {addedLabel && <span className="absolute start-2 top-2 rounded-lg bg-black/40 px-[7px] py-0.5 text-[11px] font-bold text-white">{addedLabel}</span>}
    </button>
    {onToggleFavorite && <button aria-label={game.name + ' ★'} aria-pressed={isFavorite}
      onClick={onToggleFavorite}
      className="absolute end-0 top-0 grid size-11 place-items-center active:scale-90 transition-transform"
    >
      <span className="grid size-[30px] place-items-center rounded-full bg-black/30">
        <Star
          className={`size-[18px] ${isFavorite ? 'text-gold fill-current' : 'text-ink'}`}
        />
      </span>
    </button>}
  </div>
);

// --- Helpers ---
