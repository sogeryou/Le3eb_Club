import { GiftButton } from '../../components/GiftButton';
import { gameLabel } from '@shared/gameOptions';
import { playStyleLabel } from '../playStyleInput';
import type { EPalService } from '@shared/types';
import { IdLabel } from '../../components/IdLabel';
import { CountLabel } from '../../i18n/count';
import { localizeServiceUnit } from '../../i18n/serviceUnit';
import { useI18n } from '../../i18n/I18nProvider';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { useApp } from '../../app/AppContext';

import { CommunityImage } from '../CommunityImage';

import { RelativeEventTime } from '../../components/RelativeEventTime';

import { ResilientImage } from '../../components/ResilientImage';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MessageSquare, ChevronRight, Play, ArrowLeft, MapPin, Venus, Mars, Copy, Check, Edit2, Gamepad2, MoreHorizontal, Flag, Ban } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { CoinIcon, ProfileLoadState, WaveAnimation } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';
import { useVoiceKey } from '../../voice/voicePlayer';
import { ModerationBanner } from '../ModerationNotice';
import { OnlineStatusTag, type PresenceStatus } from '../OnlineStatusTag';
import { accountDeletionCopy } from '../../components/accountDeletionCopy';

const OWN_STATUS: Record<string, PresenceStatus> = { ONLINE: 'Online', PLAYING: 'Playing', RESTING: 'Resting', OFFLINE: 'Offline' };

/** The play key on a game card: plays that game's approved recording; without one the tap does what it did before. */
function ServiceVoiceKey({ url, label, playing, onPlay }: { url?: string; label: string; playing: boolean; onPlay: (event: React.MouseEvent) => void }) {
  const voice = useVoiceKey(url, playing, onPlay);
  return (
    <button
      type="button"
      aria-label={label}
      {...voice.marks}
      onClick={event => { event.stopPropagation(); voice.toggle(event); }}
      className="absolute end-1.5 top-1.5 grid size-11 place-items-center"
    >
      <span className="grid size-9 place-items-center rounded-full bg-brand text-white">
        {voice.playing ? <WaveAnimation color="bg-white" /> : <Play className="size-4 fill-current" aria-hidden="true" />}
      </span>
    </button>
  );
}

/**
 * Service cards. With several games the cards sit in one swipeable row and the
 * card nearest the start edge is the active service, in both directions: scrolling
 * the row selects the card, and a selection made elsewhere moves the row. With one
 * game the card fills the row.
 */
function ServiceCards({ services, activeId, onActive, playing, onPlay }: {
  services: EPalService[];
  activeId: string | null;
  onActive: (id: string) => void;
  playing: boolean;
  onPlay: (event: React.MouseEvent) => void;
}) {
  const { locale } = useI18n();
  const copy = useSourceCopy();
  const row = useRef<HTMLDivElement>(null);
  const multiple = services.length > 1;
  const activeIndex = Math.max(0, services.findIndex(service => service.id === activeId));
  const step = (element: HTMLDivElement) => {
    const first = element.firstElementChild as HTMLElement | null;
    return first ? first.offsetWidth + 12 : 1;
  };
  const indexAt = (element: HTMLDivElement) =>
    Math.max(0, Math.min(services.length - 1, Math.round(Math.abs(element.scrollLeft) / step(element))));
  const scrollTo = (index: number, behavior: ScrollBehavior = 'smooth') => {
    const element = row.current;
    if (!element) return;
    const direction = getComputedStyle(element).direction === 'rtl' ? -1 : 1;
    element.scrollTo({ left: direction * index * step(element), behavior });
  };
  // The row always shows the selected service. It remounts at the first card when the
  // tab is reopened or the order page is left, and the selection can also change from
  // outside (the order page, a detail reload), so bring the selected card back into place.
  useLayoutEffect(() => {
    const element = row.current;
    if (!multiple || !element || indexAt(element) === activeIndex) return;
    scrollTo(activeIndex, 'instant');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the selected card and the card count matter
  }, [activeIndex, services.length, multiple]);
  return (
    <>
      <div
        ref={row}
        data-service-cards
        onScroll={({ currentTarget }) => {
          if (!multiple) return;
          // No waiting for the scroll to settle: Play must never order a card that has already left.
          const id = services[indexAt(currentTarget)].id;
          if (id !== activeId) onActive(id);
        }}
        className={multiple ? '-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 no-scrollbar' : ''}
      >
        {services.map((service, index) => {
          const variant = service.variants[0];
          return (
            <div
              key={`profile-service-${service.id}`}
              data-service-card={service.id}
              onClick={() => { if (multiple && index !== activeIndex) scrollTo(index); }}
              className={`relative overflow-hidden rounded-2xl bg-surface-1 ${multiple ? 'w-[min(300px,82vw)] shrink-0 cursor-pointer snap-start' : 'w-full'}`}
            >
              <div className="relative aspect-video">
                <ResilientImage src={service.posterUrl} alt="" className="absolute inset-0 size-full object-cover" referrerPolicy="no-referrer" />
                <div className="absolute inset-0 flex flex-col justify-end gap-0.5 bg-gradient-to-t from-black/85 via-black/20 to-transparent p-3.5 text-ink">
                  <h3 className="text-xl font-bold leading-tight"><bdi>{service.name}</bdi></h3>
                  <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-ink">
                    {service.rating > 0 && <>
                      <span className="text-gold" aria-hidden="true">★</span>
                      <span><LocalizedNumber value={service.rating} options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} /></span>
                      <span aria-hidden="true">·</span>
                    </>}
                    <span><LocalizedNumber value={service.orderCount} /> <CountLabel noun="Orders" arabic="طلبات" /></span>
                    {variant && <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <CoinIcon className="size-3" /><LocalizedNumber value={variant.price} /> <span>/ {localizeServiceUnit(variant.unit, locale)}</span>
                      </span>
                    </>}
                  </p>
                </div>
              </div>
              <ServiceVoiceKey url={service.voiceUrl} label={copy('Voice intro', 'المقدمة الصوتية')} playing={playing} onPlay={onPlay} />
            </div>
          );
        })}
      </div>
      {multiple && (
        <div className="flex justify-center gap-1.5 pt-2.5" aria-hidden="true">
          {services.map((service, index) => (
            <span key={`profile-service-dot-${service.id}`}
              className={`h-1.5 rounded-full transition-all duration-300 ${index === activeIndex ? 'w-[18px] bg-brand' : 'w-1.5 bg-surface-3'}`} />
          ))}
        </div>
      )}
    </>
  );
}

export function CompanionProfilePage() {
 const { locale: displayLocale, t: message } = useI18n();
  const localizeStatic = useSourceCopy();
  const { setEpalToUnfollow } = useApp();
  const {
    backLabel,
    authUser,
    myCompanion,
    selectedEPal,
    playingEPalId,
    activeServiceId,
    setActiveServiceId,
    profileTab,
    setProfileTab,
    setSelectedPlaylinkId,
    setShowPlaylinkModal,
    showServiceDetails,
    setShowServiceDetails,
    setShowUnfollowModal,
    setContactsTab,
    userStatus,
    copied,
    followedEPals,
    followersOfMe,
    toggleFollow,
    copyToClipboard,
    navigateTo,
    handleBack,
    handlePlayToggle,
    locale,
    isInteractionBlocked,
    isAuthenticated,
    blockedUsers,
    pendingRelations,
    profilePosts,
    profilePostsStatus,
    retryProfilePosts,
    community,
    submitModerationAppeal,
    profileReadState,
    retryProfileRead,
    ownProfile,
    profileUnavailable,
    relationshipLabels,
    t,
    setIsReportModalOpen,
    setReportContext,
    setIsBlockConfirmOpen,
    isProfileMoreOpen,
    setIsProfileMoreOpen,
  } = usePresentation();
  const deletionCopy = accountDeletionCopy(locale);
  // The top bar starts clear over the cover and turns solid once the name has scrolled under it.
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 150);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  if (!(selectedEPal && !profileUnavailable)) return null;
  const isSelf = selectedEPal.userId === authUser?.id || selectedEPal.id === myCompanion?.id;
  const services = selectedEPal.services ?? [];
  const activeService = services.find(service => service.id === activeServiceId) ?? services[0];
  const following = followedEPals.has(selectedEPal.id);
  const status: PresenceStatus | undefined = isSelf && myCompanion
    ? OWN_STATUS[userStatus] ?? 'Offline'
    : selectedEPal.onlineStatus;
  const cover = services[0]?.posterUrl ?? selectedEPal.playlinks?.[0]?.posterUrl ?? selectedEPal.avatarUrl;
  const barKey = `inline-grid size-11 shrink-0 place-items-center rounded-full text-white transition-colors ${solid ? 'hover:bg-surface-2' : 'bg-black/30'}`;
  const canChat = selectedEPal.canChat ?? !isAuthenticated;
  const tabs = [
    { id: 'Playlink', label: localizeStatic("Playlink", "روابط اللعب") },
    { id: 'Service', label: localizeStatic("Service", "الخدمات"), hidden: services.length === 0 },
    { id: 'Post', label: localizeStatic("Post", "المنشورات") },
  ].filter(tab => !tab.hidden);
  const openContacts = (tab: 'FOLLOWERS' | 'FOLLOWING') => {
    setContactsTab(tab);
    navigateTo('CONTACTS');
  };
  const counts = ([
    ['FOLLOWERS', selectedEPal.followersCount, 'Followers'],
    ['FOLLOWING', selectedEPal.followingCount, 'Following'],
  ] as const).map(([tab, value, noun]) => {
    const content = <>
      <b className="font-bold text-ink"><LocalizedNumber value={value ?? '—'} /></b>{' '}
      <span className="text-ink-2"><CountLabel noun={noun} /></span>
    </>;
    return ownProfile
      ? <button type="button" key={tab} onClick={() => openContacts(tab)} className="min-h-11">{content}</button>
      : <span key={tab} className="inline-flex min-h-11 items-center gap-1">{content}</span>;
  });
  return (
            <motion.div
              key="profile"
              className="pb-28"
            >
              <div className={`sticky top-0 z-50 -mb-[52px] flex h-[52px] items-center gap-1.5 px-1 transition-colors duration-200 ${solid ? 'bg-canvas shadow-[0_1px_0_rgba(255,255,255,0.08)]' : ''}`}>
                <button aria-label={backLabel} onClick={handleBack} className={barKey}>
                  <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
                </button>
                <div aria-hidden="true" className={`min-w-0 flex-1 truncate text-lg font-bold transition-opacity duration-200 ${solid ? 'opacity-100' : 'opacity-0'}`}>
                  <bdi>{selectedEPal.name}</bdi>
                </div>
                {!isSelf && (
                  <div className="relative">
                    <button
                      aria-label={relationshipLabels.profileOptions} onClick={() => setIsProfileMoreOpen(!isProfileMoreOpen)}
                      className={barKey}
                    >
                      <MoreHorizontal className="w-6 h-6" />
                    </button>

                    <AnimatePresence>
                      {isProfileMoreOpen && (
                        <>
                          <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setIsProfileMoreOpen(false)}
                            className="fixed inset-0 z-[60]"
                          />
                          <motion.div
                            initial={{ opacity: 0, scale: 0.95, y: -10 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: -10 }}
                            className="absolute top-12 end-0 w-44 raised-2 rounded-2xl shadow-2xl overflow-hidden z-[70] p-1.5"
                          >
                            <button
                              onClick={() => {
                                setIsProfileMoreOpen(false);
                                setReportContext('USER');
                                setIsReportModalOpen(true);
                              }}
                              className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 text-start text-ink hover:bg-surface-1"
                            >
                              <Flag className="size-[18px] text-ink-2" />
                              <span className="text-sm font-semibold">{t('report')}</span>
                            </button>
                            <button
                              onClick={() => {
                                setIsProfileMoreOpen(false);
                                setIsBlockConfirmOpen(true);
                              }}
                              className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 text-start text-red-400 hover:bg-red-500/10"
                            >
                              <Ban className="size-[18px]" />
                              <span className="text-sm font-semibold">
                                {blockedUsers.has(selectedEPal.id) ? relationshipLabels.unblock : relationshipLabels.block}
                              </span>
                            </button>
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                  </div>
                )}
                {ownProfile && (
                  <button
                    onClick={() => navigateTo('SETTINGS_EDIT_PROFILE')}
                    aria-label={localizeStatic("Edit Profile", "تعديل الملف الشخصي")}
                    className={barKey}
                  >
                    <Edit2 className="size-5" />
                  </button>
                )}
              </div>

              <div className="relative h-[140px] bg-surface-1">
                <ResilientImage src={cover} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
                <div className="absolute inset-0 bg-gradient-to-b from-canvas/25 to-canvas/75" />
              </div>

              <div className="relative -mt-[46px] px-4">
                <div className="flex items-end justify-between gap-3">
                  <ResilientImage kind="avatar" src={selectedEPal.avatarUrl} alt={selectedEPal.name}
                    className="size-[88px] shrink-0 rounded-full object-cover ring-4 ring-canvas" referrerPolicy="no-referrer" />
                  {!isSelf && (
                    <button
                      disabled={pendingRelations.size > 0}
                      aria-pressed={following}
                      onClick={() => {
                        if (!following) return void toggleFollow(selectedEPal.id);
                        // Unfollowing always asks first.
                        setEpalToUnfollow(selectedEPal);
                        setShowUnfollowModal(true);
                      }}
                      className={`min-h-11 min-w-[92px] shrink-0 rounded-full px-4 text-sm font-bold text-white transition-colors disabled:opacity-60 ${
                        following ? 'bg-surface-2' : 'bg-brand text-white'}`}
                    >
                      {following ? (displayLocale === 'tr' ? message('community.following') : localizeStatic("Following", "تتابعه"))
                        : followersOfMe.has(selectedEPal.id) ? localizeStatic("Follow back", "رد المتابعة")
                        : localizeStatic("Follow", "متابعة")}
                    </button>
                  )}
                </div>

                <div className="mt-2.5 flex min-w-0 items-center gap-1.5">
                  <h1 className="min-w-0 break-words text-[22px] font-extrabold leading-tight tracking-tight"><bdi>{selectedEPal.name}</bdi></h1>
                  {selectedEPal.gender === 'Female' && <Venus className="size-[18px] shrink-0 text-pink-300" aria-hidden="true" />}
                  {selectedEPal.gender === 'Male' && <Mars className="size-[18px] shrink-0 text-sky-300" aria-hidden="true" />}
                </div>

                <div className="-my-1.5 flex items-center text-[13px] text-ink-2">
                  <IdLabel value={selectedEPal.id.slice(0, 8)} />
                  <button
                    aria-label={localizeStatic("Copy ID", "نسخ المعرّف")}
                    onClick={() => copyToClipboard(selectedEPal.id)}
                    className="grid size-11 place-items-center rounded-full"
                  >
                    {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                  </button>
                </div>

                <div className="-my-1.5 flex flex-wrap items-center gap-x-4 text-[13px]">{counts}</div>

                {(status || selectedEPal.region) && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
                    {status && <OnlineStatusTag status={status} />}
                    {selectedEPal.region && (
                      <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" aria-hidden="true" />{selectedEPal.region}</span>
                    )}
                  </div>
                )}

                {selectedEPal.bio && <p dir="auto" className="mb-1 mt-2.5 text-[15px] leading-snug text-ink">{selectedEPal.bio}</p>}
              </div>

              {/* Profile Tabs */}
              <div className="sticky top-14 z-40 mt-2 flex border-b border-line bg-canvas px-4">
                {tabs.map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setProfileTab(tab.id as 'Playlink' | 'Service' | 'Post')}
                    aria-pressed={profileTab === tab.id}
                    className={`relative min-h-11 flex-1 text-center text-[15px] font-bold transition-colors ${profileTab === tab.id ? 'text-ink' : 'text-ink-3'}`}
                  >
                    {tab.label}
                    {profileTab === tab.id && (
                      <motion.div layoutId="activeTab" className="absolute inset-x-0 -bottom-px h-[3px] rounded-t-full bg-brand" />
                    )}
                  </button>
                ))}
              </div>

              <div className="px-4">
                {profileTab === 'Service' && activeService && (
                  <div className="pt-3.5">
                    <ServiceCards
                      services={services}
                      activeId={activeService.id}
                      onActive={setActiveServiceId}
                      playing={playingEPalId === selectedEPal.id}
                      onPlay={event => handlePlayToggle(selectedEPal.id, event)}
                    />

                    {activeService.description && <p dir="auto" className="mt-3 text-[15px] leading-snug text-ink">{activeService.description}</p>}

                    {activeService.details && Object.values(activeService.details).some(Boolean) && (
                      <>
                        <AnimatePresence initial={false}>
                          {showServiceDetails && (
                            <motion.dl
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              className="divide-y divide-line overflow-hidden"
                            >
                              {([
                                ['rank', localizeStatic("Rank", "الرتبة")],
                                ['server', localizeStatic("Server", "الخادم")],
                                ['main', localizeStatic("Main", "الدور الرئيسي")],
                                ['style', localizeStatic("Style", "أسلوب اللعب")],
                                ['platform', localizeStatic("Platform", "المنصة")],
                              ] as const).filter(([key]) => activeService.details?.[key]).map(([key, label]) => (
                                <div key={key} className="flex justify-between gap-3 py-2.5 text-sm">
                                  <dt className="text-ink-2">{label}</dt>
                                  <dd className="text-ink"><bdi>{activeService.details?.[key]}</bdi></dd>
                                </div>
                              ))}
                            </motion.dl>
                          )}
                        </AnimatePresence>
                        <button
                          onClick={() => setShowServiceDetails(!showServiceDetails)}
                          aria-expanded={showServiceDetails}
                          className="min-h-11 text-sm font-semibold text-brand-ink"
                        >
                          {showServiceDetails ? localizeStatic("View Less", "عرض أقل") : localizeStatic("View More", "عرض المزيد")}
                        </button>
                      </>
                    )}

                    <h4 className="pb-1 pt-4 text-[13px] font-semibold text-ink-2">{localizeStatic("Service Types", "أنواع الخدمة")}</h4>
                    <div className="divide-y divide-line">
                      {activeService.variants.map(v => {
                        const text = (
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold text-ink"><bdi>{v.name}</bdi></span>
                            <span className="flex items-center gap-1 text-[13.5px] text-ink-2">
                              <CoinIcon /> <LocalizedNumber value={v.price} /> <span>/ {localizeServiceUnit(v.unit, displayLocale)}</span>
                            </span>
                          </span>
                        );
                        return ownProfile
                          ? <div key={v.name} className="flex min-h-[54px] items-center py-2">{text}</div>
                          : (
                            <button
                              key={v.name}
                              onClick={() => navigateTo('ORDER_CONFIRM', { epal: selectedEPal, variant: v })}
                              className="flex min-h-[54px] w-full items-center gap-3 py-2 text-start"
                            >
                              {text}
                              <ChevronRight className="size-[18px] shrink-0 text-ink-3 rtl:rotate-180" aria-hidden="true" />
                            </button>
                          );
                      })}
                    </div>

                    {/* Reviews: tags and a link to the full list only. */}
                    <div className="flex items-center justify-between pt-4">
                      <h3 className="text-[17px] font-bold">{localizeStatic("User Reviews", "تقييمات المستخدمين")}</h3>
                      <button
                        onClick={() => navigateTo('ALL_REVIEWS', { epal: selectedEPal })}
                        className="inline-flex min-h-11 items-center gap-0.5 ps-2 text-sm font-semibold text-brand-ink"
                      >{localizeStatic("View All", "عرض الكل")}<ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
                      </button>
                    </div>
                    {selectedEPal.reviewTags && selectedEPal.reviewTags.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {selectedEPal.reviewTags.map((tag, idx) => (
                          <span key={`${tag.name}-${idx}`} className="inline-flex h-[30px] items-center gap-1.5 rounded-full bg-surface-1 px-3 text-[13px] font-semibold text-ink-2">
                            <bdi>{tag.name}</bdi> <span className="text-ink-3">{tag.count}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {profileTab === 'Playlink' && (
                  <div className="pt-3">
                    {ownProfile && <button type="button" onClick={() => navigateTo('MANAGE_PLAYLINKS')}
                      className="mb-3 flex h-11 w-full items-center justify-center gap-2 rounded-[14px] bg-surface-2 text-sm font-bold text-ink">
                      <Gamepad2 className="size-[18px]" aria-hidden="true" />{localizeStatic("Manage Playlinks", "إدارة روابط اللعب")}
                    </button>}
                    {!selectedEPal.playlinks && <ProfileLoadState failed={profileReadState === 'error'} retry={retryProfileRead}
                      message={ownProfile ? undefined : localizeStatic("Could not load this profile.", "تعذر تحميل هذا الملف الشخصي.")} />}
                    {selectedEPal.playlinks?.length === 0 && <p className="py-10 text-center text-sm text-ink-2">{localizeStatic("No Playlinks Found", "لا توجد روابط لعب")}</p>}
                    <div className="grid grid-cols-2 gap-2.5">
                      {selectedEPal.playlinks?.map((pl) => (
                        <button
                          key={pl.id}
                          onClick={() => {
                            setSelectedPlaylinkId(pl.id);
                            setShowPlaylinkModal(true);
                          }}
                          className="relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-[14px] p-2.5 text-start text-ink"
                        >
                          <ResilientImage
                            src={pl.posterUrl}
                            className="absolute inset-0 w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                          <span className="relative text-xs opacity-80"><bdi>{pl.gameName}</bdi></span>
                          <span className="relative mt-0.5 text-[17px] font-bold leading-tight [overflow-wrap:anywhere]"><bdi>{pl.nickname}</bdi></span>
                          <span className="relative mt-0.5 truncate text-[11.5px] font-semibold opacity-80">
                            {[pl.rank, pl.server, pl.role, pl.platform].filter(Boolean).map(tag => gameLabel(tag!, displayLocale))
                              .concat(pl.style ? [playStyleLabel(pl.style, displayLocale)] : []).slice(0, 2).join(' · ')}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {profileTab === 'Post' && (
                  <div className="divide-y divide-line">
                    {profilePosts.length === 0 && (profilePostsStatus === 'error' ? (
                      <div role="alert" className="space-y-1 py-8 text-center text-sm">
                        <p>{community.loadError}</p>
                        <button type="button" onClick={retryProfilePosts} className="min-h-11 min-w-11 rounded-xl px-3 font-semibold text-brand-ink">{community.retry}</button>
                      </div>
                    ) : profilePostsStatus === 'loading' ? (
                      <p role="status" className="py-10 text-center text-sm text-ink-2">{community.loading}</p>
                    ) : (
                      <p className="py-10 text-center text-sm text-ink-2">{localizeStatic("No posts yet", "لا توجد منشورات بعد")}</p>
                    ))}
                    {profilePosts.map((post) => (
                      <div
                        key={post.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => navigateTo('POST_DETAIL', { post })}
                        onKeyDown={event => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            navigateTo('POST_DETAIL', { post });
                          }
                        }}
                        className="w-full cursor-pointer space-y-2.5 py-3.5 text-start"
                      >
                        <div className="flex items-center gap-2.5">
                          <ResilientImage kind="avatar" src={post.userAvatar} className="size-9 rounded-full object-cover" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold">{post.accountDeleted ? deletionCopy.deletedAccount : post.userName}</p>
                            <RelativeEventTime timestamp={post.timestamp}
                              className="block text-xs text-ink-3" />
                          </div>
                        </div>
                        {post.accountDeleted ? (
                          <p dir="auto" className="text-sm italic text-ink-2">{deletionCopy.deletedPost}</p>
                        ) : post.moderation?.status === 'TAKEN_DOWN' ? (
                          <ModerationBanner
                            targetType="COMMUNITY_POST"
                            targetId={post.id}
                            postId={post.id}
                            moderation={post.moderation}
                            originalContent={post.content}
                            originalImages={post.images}
                            compact
                            onAppeal={submitModerationAppeal}
                          />
                        ) : (
                          <>
                            {post.moderation?.status === 'RESTORED' && (
                              <ModerationBanner
                                targetType="COMMUNITY_POST"
                                targetId={post.id}
                                postId={post.id}
                                moderation={post.moderation}
                                compact
                              />
                            )}
                            <p dir="auto" className="text-[15px] text-ink line-clamp-3 [overflow-wrap:anywhere]">{post.content}</p>
                            {post.images && post.images.length > 0 && (
                              <div className={`grid ${post.images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                                {post.images.slice(0, 2).map((img, idx) => (
                                  <div key={`${img}-${idx}`} className="aspect-video rounded-xl bg-surface-1 overflow-hidden">
                                    <CommunityImage src={img} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                  </div>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Profile actions */}
              {!ownProfile && (canChat || Boolean(selectedEPal.services?.length)) && <div className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-canvas px-4 pb-4 pt-2.5">
                <div className="mx-auto flex max-w-md gap-2.5">
                  {selectedEPal.services?.length ? <GiftButton companionId={selectedEPal.id} name={selectedEPal.name}/> : null}
                  {/* The server decides who can be messaged. A guest still sees the button, which asks them to log in. */}
                  {canChat && <button
                    data-profile-chat
                    onClick={() => {
                      if (!selectedEPal) return;
                      if (isInteractionBlocked(selectedEPal.id)) return;
                      navigateTo('IM_DETAIL', selectedEPal.chatCompanionId ? {companionId: selectedEPal.chatCompanionId} : {userId: selectedEPal.userId});
                    }}
                    className="flex h-12 flex-1 items-center justify-center gap-2 rounded-[14px] bg-surface-2 font-bold text-ink"
                  >
                    <MessageSquare className="size-[18px]" aria-hidden="true" />{localizeStatic("Chat", "محادثة")}</button>}
                  {selectedEPal.services?.some(service => service.variants.length > 0) && <button
                    onClick={() => {
                      if (isInteractionBlocked(selectedEPal.id)) return;
                      const variant = activeService?.variants[0];
                      if (variant) navigateTo('ORDER_CONFIRM', { epal: selectedEPal, variant });
                    }}
                    className="flex h-12 flex-1 items-center justify-center gap-2 rounded-[14px] bg-brand font-bold text-white"
                  >
                    <Play className="size-[18px] fill-current" aria-hidden="true" />{localizeStatic("Play", "العب")}</button>}
                </div>
              </div>}
            </motion.div>
  );
}
