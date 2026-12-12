import { IdLabel } from '../../components/IdLabel';
import { CountLabel } from '../../i18n/count';
import { localizeServiceUnit } from '../../i18n/serviceUnit';
import { useI18n } from '../../i18n/I18nProvider';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { useSourceCopy } from '../../i18n/sourceCopy';



import { CommunityImage } from '../CommunityImage';

import { RelativeEventTime } from '../../components/RelativeEventTime';

import { SourceLabel } from '../SourceLabel';




import { ResilientImage } from '../../components/ResilientImage';







import React from 'react';
import { Gamepad2, Star, MessageSquare, ChevronRight, Play, ArrowLeft, CheckCircle2, MapPin, Heart, Venus, Mars, Copy, Check, Edit2, Layout, Monitor, Smartphone, ChevronDown, ChevronUp, MoreHorizontal, Flag, Ban } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';






import { CoinIcon, GlassCard, ProfileLoadState, WaveAnimation } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';
import { ModerationBanner } from '../ModerationNotice';
import { accountDeletionCopy } from '../../components/accountDeletionCopy';

export function CompanionProfilePage() {
 const { locale: displayLocale } = useI18n();
  const localizeStatic = useSourceCopy();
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
    blockedUsers,
    pendingRelations,
    profilePosts,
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
  if (!(selectedEPal && !profileUnavailable)) return null;
  return (
            <motion.div
              key="profile"
              className="space-y-0 pb-28"
            >
              <div className="relative h-[clamp(10rem,28vh,17rem)]">
                <ResilientImage kind="avatar"
                  src={selectedEPal.avatarUrl}
                  alt={selectedEPal.name}
                  className="w-full h-full object-cover object-top"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0f071a] via-transparent to-black/40" />

                {/* Back Button */}
                <div className="absolute top-6 left-6 right-6 flex justify-between items-center z-50">
                  <button aria-label={backLabel}
                    onClick={handleBack}
                    className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 bg-black/20 backdrop-blur-md border border-white/10 rounded-full text-white hover:bg-black/40 transition-all"
                  >
                    <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
                  </button>
                  <div className="flex items-center gap-2">
                    {selectedEPal.userId !== authUser?.id && selectedEPal.id !== myCompanion?.id && (
                      <div className="relative">
                        <button
                          aria-label={relationshipLabels.profileOptions} onClick={() => setIsProfileMoreOpen(!isProfileMoreOpen)}
                          className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 bg-black/20 backdrop-blur-md border border-white/10 rounded-full text-white hover:bg-black/40 transition-all"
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
                                className="absolute top-12 right-0 w-40 bg-[#1a0b2e] border border-white/10 rounded-2xl shadow-2xl overflow-hidden z-[70] p-1.5"
                              >
                                <button
                                  onClick={() => {
                                    setIsProfileMoreOpen(false);
                                    setReportContext('USER');
                                    setIsReportModalOpen(true);
                                  }}
                                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-white/5 transition-all text-gray-300 hover:text-white"
                                >
                                  <Flag className="w-4 h-4 text-gray-500" />
                                  <span className="text-xs font-bold">{t('report')}</span>
                                </button>
                                <button
                                  onClick={() => {
                                    setIsProfileMoreOpen(false);
                                    setIsBlockConfirmOpen(true);
                                  }}
                                  className="w-full flex items-center gap-3 px-4 py-3 rounded-xl hover:bg-red-500/10 transition-all text-red-400"
                                >
                                  <Ban className="w-4 h-4" />
                                  <span className="text-xs font-bold">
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
                        className="grid size-11 place-items-center rounded-full border border-white/10 bg-black/20 text-white hover:bg-black/40"
                      >
                        <Edit2 className="size-5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="px-6 -mt-12 relative z-10 space-y-6">
                {/* Avatar Frame */}
                <div className="absolute -top-12 start-10 w-24 h-24 rounded-3xl border-4 border-[#0f071a] overflow-hidden shadow-2xl z-30">
                  <ResilientImage kind="avatar" src={selectedEPal.avatarUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </div>

                <GlassCard className="p-5 pt-16 space-y-3 relative z-20 shadow-2xl">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <h1 className="min-w-0 break-words text-xl font-bold tracking-tight"><bdi>{selectedEPal.name}</bdi></h1>
                      {selectedEPal.gender && (
                        <div className={`flex items-center justify-center w-5 h-5 rounded-full shrink-0 ${selectedEPal.gender === 'Female' ? 'bg-pink-500/20 text-pink-400' : 'bg-blue-500/20 text-blue-400'}`}>
                          {selectedEPal.gender === 'Female' ? <Venus className="w-3 h-3" /> : <Mars className="w-3 h-3" />}
                        </div>
                      )}
                    </div>
                    {selectedEPal && selectedEPal.userId !== authUser?.id && selectedEPal.id !== myCompanion?.id && (
                      <button
                        disabled={pendingRelations.size > 0}
                        onClick={() => toggleFollow(selectedEPal.id)}
                        className={`flex min-h-11 max-w-full shrink-0 items-center gap-1.5 px-3 py-1.5 rounded-xl active:scale-95 transition-all group ${
                          selectedEPal && followedEPals.has(selectedEPal.id)
                            ? 'bg-white/10 border border-white/20'
                            : 'bg-purple-600 shadow-[0_0_20px_rgba(168,85,247,0.4)]'
                        }`}
                      >
                        <Heart
                          className={`w-3.5 h-3.5 text-white ${
                            selectedEPal && followedEPals.has(selectedEPal.id) ? 'fill-current' : ''
                          }`}
                        />
                        <span className="text-[10px] font-bold text-white normal-case tracking-widest">
                          {selectedEPal && followedEPals.has(selectedEPal.id) ? (followersOfMe.has(selectedEPal.id) ? (localizeStatic("Mutual", "متابعة متبادلة")) : (localizeStatic("Following", "تتابعه"))) : (followersOfMe.has(selectedEPal.id) ? (localizeStatic("Follow back", "رد المتابعة")) : (localizeStatic("Follow", "متابعة")))}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex flex-col gap-1.5 pt-1">
                      <div className="flex items-center gap-1 text-[10px] text-gray-500 font-bold">
                        <span className="bg-white/5 px-1.5 py-0.5 rounded border border-white/10 normal-case tracking-tight"><IdLabel value={selectedEPal.id.slice(0, 8)} /></span>
                        <button
                          onClick={() => copyToClipboard(selectedEPal.id)}
                          className="p-1 hover:bg-white/10 rounded-md transition-colors"
                        >
                          {copied ? <Check className="w-2.5 h-2.5 text-purple-400" /> : <Copy className="w-2.5 h-2.5" />}
                        </button>
                      </div>

                      <div className="flex items-center gap-3 text-[10px] font-bold text-gray-500">
                        <div className="flex items-center gap-1">
                          <span><LocalizedNumber value={selectedEPal.followersCount ?? '—'} /></span>{' '}
                          <span className="font-medium opacity-60"><CountLabel noun="Followers" /></span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span><LocalizedNumber value={selectedEPal.followingCount ?? '—'} /></span>{' '}
                          <span className="font-medium opacity-60"><CountLabel noun="Following" /></span>
                        </div>
                      </div>
                    </div>

                    {/* Info Badges */}
                      <div className="flex flex-wrap gap-2">
                        {selectedEPal.onlineStatus && (
                          <div className="flex items-center gap-1 bg-purple-500/20 px-2 py-1 rounded-lg text-purple-400">
                            <div className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-pulse" />
                            <span className="text-[10px] font-bold uppercase">
                              {t(({ Online: 'online', Offline: 'offline', Busy: 'busy' } as const)[selectedEPal.onlineStatus])}
                            </span>
                          </div>
                        )}

                        {selectedEPal.region && (
                          <div className="flex items-center gap-1 bg-white/5 border border-white/10 px-2 py-1 rounded-lg text-gray-400">
                            <MapPin className="w-3 h-3" />
                            <span className="text-[10px] font-bold normal-case">{selectedEPal.region}</span>
                          </div>
                        )}
                      </div>

                      {selectedEPal.bio && (
                        <p className="text-xs text-gray-400 leading-relaxed px-1">
                          {selectedEPal.bio}
                        </p>
                      )}
                    </div>
                </GlassCard>

                {/* Profile Tabs */}
                <div className="flex justify-between items-center px-2 py-4 border-b border-white/5 sticky top-0 bg-[#0f071a]/80 backdrop-blur-xl z-40 -mx-6 px-8">
                  {[
                    { id: 'Playlink', icon: Play, label: localizeStatic("Playlink", "روابط اللعب") },
                    { id: 'Service', icon: Gamepad2, label: localizeStatic("Service", "الخدمات"), hidden: !selectedEPal.services || selectedEPal.services.length === 0 },
                    { id: 'Post', icon: Layout, label: localizeStatic("Post", "المنشورات") }
                  ].filter(tab => !tab.hidden).map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setProfileTab(tab.id as 'Playlink' | 'Service' | 'Post')}
                      aria-pressed={profileTab === tab.id}
                      className={`relative flex min-h-11 min-w-11 flex-col items-center justify-center gap-1.5 transition-all duration-300 ${profileTab === tab.id ? 'text-purple-400' : 'text-gray-500 hover:text-gray-300'}`}
                    >
                      <tab.icon className={`w-5 h-5 ${profileTab === tab.id ? 'fill-current' : ''}`} />
                      <span className="text-[10px] font-bold uppercase tracking-widest"><SourceLabel text={tab.label} /></span>
                      {profileTab === tab.id && (
                        <motion.div
                          layoutId="activeTab"
                          className="absolute -bottom-4 left-0 right-0 h-0.5 bg-purple-400 rounded-full"
                        />
                      )}
                    </button>
                  ))}
                </div>

                {profileTab === 'Service' && selectedEPal.services && selectedEPal.services.length > 0 && (
                  <div className="space-y-6 pt-2 relative z-30">
                    <div className="flex gap-4 overflow-x-auto pt-4 pb-6 no-scrollbar -mx-2 px-2">
                      {selectedEPal.services.map(service => {
                        return (
                          <button
                            key={`profile-service-tab-${service.id}`}
                            onClick={() => setActiveServiceId(service.id)}
                            className={`flex flex-col items-center gap-2 shrink-0 transition-all duration-300 ${activeServiceId === service.id ? 'opacity-100' : 'opacity-40 hover:opacity-70'}`}
                          >
                            <div className={`w-20 h-28 rounded-2xl overflow-hidden border-2 transition-all duration-300 ${activeServiceId === service.id ? 'border-purple-400 shadow-[0_0_25px_rgba(168,85,247,0.7)] scale-110' : 'border-white/10'}`}>
                              <ResilientImage
                                src={service.posterUrl}
                                alt={service.name}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            </div>
                            <span className={`text-[10px] font-bold normal-case tracking-tighter ${activeServiceId === service.id ? 'text-white' : 'text-gray-500'}`}>{service.name}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Active Service Content */}
                    {selectedEPal.services.find(s => s.id === activeServiceId) && (
                      <div className="space-y-6">
                        {(() => {
                          const service = selectedEPal.services.find(s => s.id === activeServiceId)!;
                          return (
                            <>
                              <GlassCard className="p-6 space-y-4">
                                <div className="space-y-4">
                                  <div className="flex justify-between items-start">
                                    <div className="space-y-1.5">
                                      <h3 className="text-xl font-bold">{service.name}</h3>
                                      <div className="flex items-center gap-4">
                                        <div className="flex items-center gap-1">
                                          <Star className="w-4 h-4 text-yellow-500 fill-current" />
                                          <span className="text-sm font-bold">{<LocalizedNumber value={service.rating} options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />}</span>
                                        </div>
                                        <div className="flex items-center gap-1">
                                          <CheckCircle2 className="w-4 h-4 text-purple-400" />
                                          <span className="text-sm font-bold"><LocalizedNumber value={service.orderCount} /> <CountLabel noun="Orders" /></span>
                                        </div>
                                      </div>
                                    </div>
                                    <button
                                      onClick={(e) => handlePlayToggle(selectedEPal.id, e)}
                                      className="w-10 h-10 bg-purple-600 border border-purple-500/50 rounded-full flex items-center justify-center shadow-lg active:scale-95 transition-all shrink-0"
                                    >
                                      {playingEPalId === selectedEPal.id ? (
                                        <WaveAnimation color="bg-white" />
                                      ) : (
                                        <Play className="w-4 h-4 text-white fill-current" />
                                      )}
                                    </button>
                                  </div>
                                </div>

                                {/* Screenshots */}
                                <ResilientImage
                                  src={service.screenshots[0]}
                                  className="w-full h-36 object-cover rounded-2xl border border-white/10"
                                  referrerPolicy="no-referrer"
                                />

                                <div className="space-y-4">
                                  <p className="text-gray-400 text-sm leading-relaxed">{service.description}</p>

                                  {/* Service Details Toggle */}
                                  {service.details && (
                                    <div className="space-y-3">
                                      <button
                                        onClick={() => setShowServiceDetails(!showServiceDetails)}
                                        className="flex items-center gap-2 text-[10px] font-bold text-purple-400 uppercase tracking-widest hover:text-purple-300 transition-colors"
                                      >
                                        {showServiceDetails ? (
                                          <>
                                            <ChevronUp className="w-3 h-3" />
                                            <SourceLabel text={"View Less"} /></>
                                        ) : (
                                          <>
                                            <ChevronDown className="w-3 h-3" />
                                            <SourceLabel text={"View More"} /></>
                                        )}
                                      </button>

                                      <AnimatePresence>
                                        {showServiceDetails && (
                                          <motion.div
                                            initial={{ height: 0, opacity: 0 }}
                                            animate={{ height: 'auto', opacity: 1 }}
                                            exit={{ height: 0, opacity: 0 }}
                                            className="overflow-hidden"
                                          >
                                            <div className="space-y-1.5 pt-1">
                                              {service.details.rank && (
                                                <div className="flex justify-between items-center p-2 bg-white/5 rounded-xl border border-white/10">
                                                  <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest"><SourceLabel text={"Rank"} /></p>
                                                  <p className="text-xs font-bold text-purple-400">{service.details.rank}</p>
                                                </div>
                                              )}
                                              {service.details.server && (
                                                <div className="flex justify-between items-center p-2 bg-white/5 rounded-xl border border-white/10">
                                                  <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest"><SourceLabel text={"Server"} /></p>
                                                  <p className="text-xs font-bold text-purple-400">{service.details.server}</p>
                                                </div>
                                              )}
                                              {service.details.main && (
                                                <div className="flex justify-between items-center p-2 bg-white/5 rounded-xl border border-white/10">
                                                  <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest"><SourceLabel text={"Main"} /></p>
                                                  <p className="text-xs font-bold text-purple-400">{service.details.main}</p>
                                                </div>
                                              )}
                                              {service.details.style && (
                                                <div className="flex justify-between items-center p-2 bg-white/5 rounded-xl border border-white/10">
                                                  <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest"><SourceLabel text={"Style"} /></p>
                                                  <p className="text-xs font-bold text-purple-400">{service.details.style}</p>
                                                </div>
                                              )}
                                              {service.details.platform && (
                                                <div className="flex justify-between items-center p-2 bg-white/5 rounded-xl border border-white/10">
                                                  <p className="text-[9px] text-gray-500 font-bold uppercase tracking-widest"><SourceLabel text={"Platform"} /></p>
                                                  <p className="text-xs font-bold text-purple-400">{service.details.platform}</p>
                                                </div>
                                              )}
                                            </div>
                                          </motion.div>
                                        )}
                                      </AnimatePresence>
                                    </div>
                                  )}
                                </div>

                                {/* Variants */}
                                <div className="space-y-3 pt-2">
                                  <h4 className="text-xs font-bold text-white uppercase tracking-widest"><SourceLabel text={"Service Types"} /></h4>
                                  <div className="grid grid-cols-1 gap-2">
                                    {service.variants.map((v) => (
                                      <button
                                        key={v.name}
                                        onClick={() => navigateTo('ORDER_CONFIRM', { epal: selectedEPal, variant: v })}
                                        className="flex justify-between items-center p-2.5 bg-white/5 rounded-xl border border-white/10 hover:bg-white/10 active:scale-[0.98] transition-all text-start"
                                      >
                                        <span className="text-sm font-bold">{v.name}</span>
                                        <span className="text-white font-bold flex items-center gap-1">
                                          {<LocalizedNumber value={v.price} />} <CoinIcon />
                                          <span className="text-[10px] text-gray-500 uppercase">/ {localizeServiceUnit(v.unit, displayLocale)}</span>
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </GlassCard>

                              {/* Reviews Section */}
                              <div className="space-y-6">
                                <div className="flex justify-between items-end px-1">
                                  <div className="space-y-1">
                                    <h3 className="text-lg font-bold"><SourceLabel text={"User Reviews"} /></h3>
                                    <div className="flex items-center gap-2">
                                      <div className="flex items-center gap-1 bg-purple-500/20 px-2 py-0.5 rounded-lg border border-purple-500/30">
                                        <Star className="w-3 h-3 text-yellow-500 fill-current" />
                                        <span className="text-sm font-bold text-purple-400">{<LocalizedNumber value={selectedEPal.rating} options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />}</span>
                                      </div>
                                      <span className="text-xs text-gray-500 font-bold"><LocalizedNumber value={selectedEPal.orderCount} /> <CountLabel noun="Ratings" /></span>
                                    </div>
                                  </div>
                                  <button
                                    onClick={() => navigateTo('ALL_REVIEWS', { epal: selectedEPal })}
                                    className="flex items-center gap-1 text-xs font-bold text-purple-400 hover:text-purple-300 transition-colors"
                                  ><SourceLabel text={"View All"} /><ChevronRight className="w-3 h-3" />
                                  </button>
                                </div>

                                {/* Review Tags */}
                                {selectedEPal.reviewTags && (
                                  <div className="flex flex-wrap gap-2 px-1">
                                    {selectedEPal.reviewTags.map((tag, idx) => (
                                      <div
                                        key={`${tag.name}-${idx}`}
                                        className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 flex items-center gap-2"
                                      >
                                        <span className="text-[11px] font-bold text-gray-300">{tag.name}</span>
                                        <span className="text-[10px] font-bold text-gray-500">{tag.count}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                <div className="space-y-3">
                                  {selectedEPal.reviews?.slice(0, 2).map(review => (
                                    <div key={review.id}>
                                      <GlassCard className="p-4 space-y-3">
                                        <div className="flex justify-between items-start">
                                          <div className="flex items-center gap-3">
                                            <ResilientImage kind="avatar" src={review.userAvatar} className="w-10 h-10 rounded-full object-cover" referrerPolicy="no-referrer" />
                                            <div>
                                              <p className="text-sm font-bold">{review.accountDeleted ? deletionCopy.deletedAccount : review.userName}</p>
                                              <div className="flex gap-0.5">
                                                {[0, 1, 2, 3, 4].map((i) => (
                        <Star key={`profile-review-detail-${review.id}-star-${i}`} className={`w-3 h-3 ${i < review.rating ? 'text-yellow-500 fill-current' : 'text-gray-700'}`} />
                                                ))}
                                              </div>
                                            </div>
                                          </div>
                                          <span className="text-[10px] text-gray-600 font-bold">{review.date}</span>
                                        </div>
                                        <p dir="auto" className="text-sm text-gray-400 italic">{review.accountDeleted ? deletionCopy.deletedReview : `"${review.comment}"`}</p>
                                      </GlassCard>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}

                {profileTab === 'Playlink' && (
                  <div className="grid grid-cols-1 gap-4 pt-4">
                    {ownProfile && <button type="button" onClick={() => navigateTo('MANAGE_PLAYLINKS')}
                      className="min-h-11 justify-self-end rounded-xl border border-purple-400/40 px-4 text-sm font-semibold text-purple-200">
                      <SourceLabel text={"Manage Playlinks"} />
                    </button>}
                    {!selectedEPal.playlinks && <ProfileLoadState failed={profileReadState === 'error'} retry={retryProfileRead} />}
                    {selectedEPal.playlinks?.length === 0 && <p className="py-8 text-center text-sm text-gray-400"><SourceLabel text={"No Playlinks Found"} /></p>}
                    {selectedEPal.playlinks?.map((pl) => (
                      <button
                        key={pl.id}
                        onClick={() => {
                          setSelectedPlaylinkId(pl.id);
                          setShowPlaylinkModal(true);
                        }}
                        className="relative aspect-[16/6] rounded-2xl overflow-hidden group active:scale-[0.98] transition-all border border-white/5"
                      >
                        <ResilientImage
                          src={pl.posterUrl}
                          className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                          referrerPolicy="no-referrer"
                        />
                        <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/20 to-transparent" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

                        <div className="absolute top-4 left-4 right-4 flex justify-between items-start">
                          <div className="space-y-1 text-start">
                            <span className="text-[10px] font-bold text-purple-400 normal-case tracking-widest bg-purple-500/10 backdrop-blur-md px-2 py-0.5 rounded border border-purple-500/20">
                              {pl.gameName}
                            </span>
                            <h3 className="text-lg font-black text-white tracking-tight normal-case">{pl.nickname}</h3>
                          </div>
                          {pl.platform && (
                            <div className="w-8 h-8 bg-black/40 backdrop-blur-md rounded-xl border border-white/10 flex items-center justify-center">
                              {pl.platform === 'PC' && <Monitor className="w-4 h-4 text-white" />}
                              {pl.platform === 'PS' && <Gamepad2 className="w-4 h-4 text-white" />}
                              {pl.platform === 'Mobile' && <Smartphone className="w-4 h-4 text-white" />}
                            </div>
                          )}
                        </div>

                        <div className="absolute bottom-4 left-4 right-4 flex flex-nowrap gap-2 overflow-hidden">
                          {[pl.rank, pl.server, pl.role, pl.style].filter(Boolean).map((tag, idx) => (
                            <span key={`playlink-tag-${pl.id}-${idx}`} className="text-[9px] font-bold text-white/90 normal-case tracking-wider bg-white/10 backdrop-blur-md px-2.5 py-1 rounded-lg border border-white/10 whitespace-nowrap shrink-0">
                              {tag}
                            </span>
                          ))}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {profileTab === 'Post' && (
                  <div className="space-y-4 pt-4">
                    {(() => {
                      const userPosts = profilePosts;
                      if (userPosts.length === 0) {
                        return (
                          <div className="py-8 text-center space-y-4">
                            <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto">
                              <Layout className="w-8 h-8 text-gray-600" />
                            </div>
                            <p className="text-gray-500 font-bold">{localizeStatic("No posts yet", "لا توجد منشورات بعد")}</p>
                          </div>
                        );
                      }
                      return userPosts.map((post) => (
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
                          className="w-full cursor-pointer text-start"
                        >
                          <GlassCard className="p-4 space-y-4 hover:bg-white/10 transition-colors">
                            <div className="flex items-center gap-3">
                              <ResilientImage kind="avatar" src={post.userAvatar} className="w-8 h-8 rounded-full object-cover" />
                              <div>
                                <p className="text-xs font-bold">{post.accountDeleted ? deletionCopy.deletedAccount : post.userName}</p>
                                <RelativeEventTime timestamp={post.timestamp}
                                  className="block text-xs text-gray-400" />
                              </div>
                            </div>
                            {post.accountDeleted ? (
                              <p dir="auto" className="text-sm italic text-gray-400">{deletionCopy.deletedPost}</p>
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
                                <p dir="auto" className="text-sm text-gray-200 line-clamp-3">{post.content}</p>
                                {post.images && post.images.length > 0 && (
                                  <div className={`grid ${post.images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                                    {post.images.slice(0, 2).map((img, idx) => (
                                      <div key={`${img}-${idx}`} className="aspect-video rounded-xl bg-white/5 overflow-hidden">
                                        <CommunityImage src={img} className="w-full h-full object-cover opacity-80" referrerPolicy="no-referrer" />
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                          </GlassCard>
                        </div>
                      ));
                    })()}
                  </div>
                )}
              </div>

              {/* Floating Profile Actions */}
              {!ownProfile && <div className="fixed bottom-0 left-0 right-0 z-50 px-6 pb-8 pt-4 pointer-events-none">
                <div className="flex gap-4 max-w-md mx-auto pointer-events-auto">
                  <button
                    onClick={() => {
                      if (!selectedEPal) return;
                      if (isInteractionBlocked(selectedEPal.id)) return;
                      navigateTo('IM_DETAIL', selectedEPal.services?.length ? {companionId: selectedEPal.id} : {userId: selectedEPal.userId});
                    }}
                    className="flex-1 py-4 rounded-2xl bg-[#1a0b2e]/90 backdrop-blur-xl border border-white/10 font-bold flex items-center justify-center gap-3 text-white shadow-2xl active:scale-95 transition-all"
                  >
                    <MessageSquare className="w-5 h-5 text-purple-400" /><SourceLabel text={"Chat"} /></button>
                  {selectedEPal.services?.some(service => service.variants.length > 0) && <button
                    onClick={() => {
                      if (selectedEPal && activeServiceId) {
                        if (isInteractionBlocked(selectedEPal.id)) return;
                        const service = selectedEPal.services?.find(s => s.id === activeServiceId);
                        if (service) {
                          navigateTo('ORDER_CONFIRM', { epal: selectedEPal, variant: service.variants[0] });
                        }
                      }
                    }}
                    className="flex-1 py-4 rounded-2xl bg-purple-600 font-bold shadow-[0_0_30px_rgba(168,85,247,0.4)] active:scale-95 transition-all flex items-center justify-center gap-3 text-white"
                  >
                    <Play className="w-5 h-5 fill-current" /><SourceLabel text={"Play"} /></button>}
                </div>
              </div>}
            </motion.div>
  );
}
