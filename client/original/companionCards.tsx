import { LocalizedNumber } from '../i18n/LocalizedNumber';
import { SourceLabel } from './SourceLabel';
import { ResilientImage } from '../components/ResilientImage';
import { useExposureBatch } from '../hooks/useExposure';
import React, { useRef, useEffect } from 'react';
import { Gamepad2, Star, Play } from 'lucide-react';
import { Game, EPal } from '@shared/types';
import { CoinIcon, GlassCard, WaveAnimation } from './presentationPrimitives';

export const EPalCard: React.FC<{
  epal: EPal;
  onProfileClick: () => void;
  onOrderClick: () => void;
  isPlaying?: boolean;
  onPlayToggle?: (e: React.MouseEvent) => void;
  badgeText?: string;
  orderLabel?: string;
}> = ({ epal, onProfileClick, onOrderClick, isPlaying, onPlayToggle, badgeText, orderLabel }) => (
  <GlassCard className="relative p-4 flex items-center gap-4 hover:bg-white/[0.05] transition-all group border-white/5">
    {/* Column 1: Avatar */}
    <div className="relative shrink-0">
      <div
        className="w-20 h-20 rounded-2xl overflow-hidden border border-white/10 cursor-pointer group-hover:border-purple-500/50 transition-all shadow-lg"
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
        onClick={(e) => {
          e.stopPropagation();
          onPlayToggle?.(e);
        }}
        className={`absolute -bottom-1 -right-1 w-7 h-7 rounded-full flex items-center justify-center shadow-xl active:scale-90 transition-all border z-10 bg-purple-600 border-purple-500/50 text-white`}
      >
        {isPlaying ? (
          <WaveAnimation color="bg-white" />
        ) : (
          <Play className="w-3 h-3 fill-current ml-0.5" />
        )}
      </button>
    </div>

    {/* Column 2: Player Info */}
    <div className="flex-1 flex flex-col gap-1 min-w-0">
      <h4
        className="font-bold text-white text-lg leading-tight cursor-pointer hover:text-purple-400 transition-colors truncate"
        onClick={onProfileClick}
      >
        {epal.name}
      </h4>

      <div className="flex items-center gap-1">
        <Star className="w-3.5 h-3.5 text-yellow-500 fill-current" />
        <span className="text-sm text-white font-bold">{<LocalizedNumber value={epal.rating} options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />}</span>
        <span className="text-[10px] text-gray-500 font-medium">
          (<LocalizedNumber value={epal.orderCount} options={{ notation: 'compact', maximumFractionDigits: 1 }} />)
        </span>
      </div>

      {badgeText && (
        <div className="mt-0.5 flex">
          <span className="text-[10px] font-bold text-gray-400 normal-case tracking-widest bg-white/5 px-2 py-0.5 rounded border border-white/5 truncate max-w-full">
            {badgeText}
          </span>
        </div>
      )}
    </div>

    {/* Column 3: Price + CTA */}
    <div className="flex flex-col items-end gap-2 shrink-0 pl-2">
      <div className="flex flex-col items-end leading-none">
        <div className="flex items-center gap-1 text-white font-bold">
          <span className="text-sm">{<LocalizedNumber value={epal.price} />}</span>
          <CoinIcon />
        </div>
        <span className="text-[9px] text-gray-500 font-bold uppercase tracking-tighter mt-0.5"><SourceLabel text={"per hour"} /></span>
      </div>

      <button
        onClick={onOrderClick}
        aria-label={orderLabel}
        className="size-11 shrink-0 bg-purple-600 hover:bg-purple-500 text-white rounded-lg flex items-center justify-center transition-all active:scale-95 shadow-[0_2px_8px_rgba(168,85,247,0.2)]"
      >
        <Gamepad2 className="w-4 h-4" />
      </button>
    </div>
  </GlassCard>
);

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
  const displayTags = epal.tags.slice(0, 2);
  const remainingCount = epal.tags.length - 2;

  const InfoContent = () => (
    <div className="flex justify-between items-start relative">
      <div className={`flex-1 min-w-0 ${variant === 'overlay' ? 'pr-8' : ''}`}>
        <div className="flex items-center gap-1.5">
          <h4 className={`font-bold truncate ${variant === 'overlay' ? 'text-white text-xs sm:text-sm' : 'text-white text-sm'}`}>{epal.name}</h4>
          <div className="flex items-center gap-0.5 shrink-0 bg-black/20 px-1 py-0.5 rounded-md">
            <Star className="w-2 h-2 text-yellow-500 fill-current" />
            <span className="text-[8px] text-white font-bold">{<LocalizedNumber value={epal.rating} options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 mt-1">
          <div className="flex gap-1 overflow-hidden">
            {displayTags.map((tag, idx) => (
              <span key={`${tag}-${idx}`} className="px-1.5 py-0.5 bg-purple-500/30 border border-purple-500/30 rounded-full text-[7px] font-bold text-purple-200 whitespace-nowrap">
                {tag}
              </span>
            ))}
            {remainingCount > 0 && (
              <span className="px-1.5 py-0.5 bg-white/10 border border-white/10 rounded-full text-[7px] font-bold text-gray-300 whitespace-nowrap">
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
            onClick={(e) => {
              e.stopPropagation();
              onPlayToggle?.(e);
            }}
            className="w-8 h-8 bg-purple-600 border border-purple-500/50 rounded-full flex items-center justify-center shadow-lg active:scale-90 transition-all"
          >
            {isPlaying ? (
              <WaveAnimation color="bg-white" />
            ) : (
              <Play className="w-3.5 h-3.5 text-white fill-current" />
            )}
          </button>
        </div>
      )}
    </div>
  );

  if (variant === 'stacked') {
    return (
      <div className={`flex flex-col gap-3 ${className}`} onClick={onProfileClick}>
        <div className="relative aspect-square rounded-[32px] overflow-hidden group shadow-2xl border border-white/5">
          <ResilientImage kind="avatar"
            src={epal.avatarUrl}
            alt={epal.name}
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
            referrerPolicy="no-referrer"
          />
          {/* Play Button inside avatar for stacked variant */}
          <div className="absolute bottom-3 right-3 z-20">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onPlayToggle?.(e);
              }}
              className="w-8 h-8 bg-purple-600 border border-purple-500/50 rounded-full flex items-center justify-center shadow-lg active:scale-90 transition-all"
            >
              {isPlaying ? (
                <WaveAnimation color="bg-white" />
              ) : (
                <Play className="w-3.5 h-3.5 text-white fill-current" />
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
      className={`relative aspect-square rounded-[32px] overflow-hidden group cursor-pointer shadow-2xl border border-white/5 ${className}`}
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
      <div className="absolute bottom-0 left-0 right-0 h-1/4 bg-black/40 backdrop-blur-xl border-t border-white/10 p-3 flex flex-col justify-center">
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
  <div className={`relative aspect-square rounded-xl overflow-hidden group border border-white/5 ${addedLabel ? 'grayscale' : ''}`}>
    <button type="button" aria-label={game.name} onClick={onClick} className="absolute inset-0 text-start">
      <ResilientImage
        src={game.imageUrl}
        alt={game.name}
        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
        referrerPolicy="no-referrer"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent p-2 flex flex-col justify-end">
        <span className="font-bold text-white text-[10px] leading-tight line-clamp-2"><bdi>{game.name}</bdi></span>
      </div>

      {addedLabel && <span className="absolute top-1 start-1 rounded bg-black/80 px-1.5 py-1 text-[10px] text-white">{addedLabel}</span>}
    </button>
    {onToggleFavorite && <button aria-label={game.name + ' ★'} aria-pressed={isFavorite}
      onClick={onToggleFavorite}
      className="absolute top-1 right-1 p-1.5 rounded-full bg-black/40 backdrop-blur-md border border-white/10 active:scale-90 transition-transform"
    >
      <Star
        className={`w-3 h-3 ${isFavorite ? 'text-yellow-500 fill-current' : 'text-white'}`}
      />
    </button>}
  </div>
);

// --- Helpers ---
