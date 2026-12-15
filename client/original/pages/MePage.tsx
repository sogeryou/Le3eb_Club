import { IdLabel } from '../../components/IdLabel';
import { CountLabel } from '../../i18n/count';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { useSourceCopy } from '../../i18n/sourceCopy';






import { SourceLabel } from '../SourceLabel';




import { ResilientImage } from '../../components/ResilientImage';







import React from 'react';
import { UserPlus, ChevronRight, CheckCircle2, ChevronDown, Zap, HelpCircle, Gem, FileText, BarChart3, Ban } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';






import { GearIcon } from '../../components/GearIcon';
import { useRegionCopy, walletDisplayState } from '../../components/RegionChangePanel';
import { CoinIcon, GlassCard } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function MePage() {
  const localizeStatic = useSourceCopy();
  const {
    authUser,
    isAuthenticated,
    openAuthModal,
    wallet,
    userDiamonds,
    userRole,
    userStatus,
    setUserStatus,
    showStatusModal,
    setShowStatusModal,
    setContactsTab,
    followedEPals,
    followersOfMe,
    navigateTo,
    userProfile,
    openMyProfile,
  } = usePresentation();
  const regionLabels = useRegionCopy();
  const displayWallet = walletDisplayState(wallet);
  return (
            <motion.div
              key="me"
              className="min-h-screen pb-20 bg-[#0f071a]"
            >
              <div className="px-6 pt-8 space-y-4 relative z-10">
                {/* User Info Card */}
                <div className="flex items-center gap-3 px-2 sm:gap-4">
                  <button type="button" className="relative shrink-0 rounded-[28px]" onClick={openMyProfile}
                    aria-label={localizeStatic("My profile", "ملفي الشخصي")}>
                    <div className="size-16 min-[400px]:size-20 rounded-[28px] border-4 border-[#0f071a] overflow-hidden shadow-2xl hover:border-purple-500/50 transition-all">
                      <ResilientImage kind="avatar" src={userProfile.avatarUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    </div>
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h1 className="laeeb-nickname min-w-0 text-xl font-black text-white">
                        <button type="button" onClick={openMyProfile} className="block min-h-11 max-w-full truncate text-start"><bdi>{userProfile.name}</bdi></button>
                      </h1>
                      {!isAuthenticated && <button className="text-sm font-bold text-purple-400" onClick={() => openAuthModal()}>{localizeStatic("Login / Sign up", "تسجيل الدخول / إنشاء حساب")}</button>}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2">
                      <span className="max-w-full min-w-0 truncate rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-gray-300"
                        title={authUser?.id}>
                        <IdLabel value={authUser?.id ?? '—'} />
                      </span>
                      <button type="button" onClick={() => setShowStatusModal(true)} aria-expanded={showStatusModal}
                        className="inline-flex min-h-11 min-w-11 shrink-0 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-purple-400">
                        <span className={`inline-flex min-h-6 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-[11px] font-semibold ${
                          userStatus === 'ONLINE' ? 'border-purple-500/30 bg-purple-500/10 text-purple-300' :
                          userStatus === 'PLAYING' ? 'border-blue-500/30 bg-blue-500/10 text-blue-300' :
                          userStatus === 'RESTING' ? 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300' :
                          'border-white/10 bg-white/5 text-gray-300'
                        }`}>
                          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
                          {userStatus === 'ONLINE' ? (localizeStatic("Online", "متصل")) :
                            userStatus === 'PLAYING' ? (localizeStatic("Playing", "يلعب الآن")) :
                            userStatus === 'RESTING' ? (localizeStatic("Resting", "في استراحة")) :
                            (localizeStatic("Offline", "غير متصل"))}
                          <ChevronDown aria-hidden="true" className="size-3 shrink-0" />
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {isAuthenticated && <div className="flex flex-wrap gap-x-5 text-sm text-gray-300">
                  <button type="button" className="min-h-11 min-w-11" onClick={() => { setContactsTab('FOLLOWERS'); navigateTo('CONTACTS'); }}>
                    <strong><LocalizedNumber value={followersOfMe.size} /></strong> <CountLabel noun="Followers" arabic="متابعون" />
                  </button>
                  <button type="button" className="min-h-11 min-w-11" onClick={() => { setContactsTab('FOLLOWING'); navigateTo('CONTACTS'); }}>
                    <strong><LocalizedNumber value={followedEPals.size} /></strong> <CountLabel noun="Following" arabic="يتابع" />
                  </button>
                </div>}
                {/* Wallet Card */}
                <GlassCard
                  className="p-6 bg-gradient-to-br from-purple-600/20 to-blue-600/20 border-purple-500/30 overflow-hidden relative group cursor-pointer"
                  role="button" tabIndex={0} aria-label={localizeStatic("Wallet", "المحفظة")}
                  onKeyDown={(event: React.KeyboardEvent) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); navigateTo('WALLET'); } }}
                  onClick={() => navigateTo('WALLET')}
                >
                  <div className="absolute -top-12 -right-12 w-32 h-32 bg-purple-500/10 rounded-full blur-3xl group-hover:bg-purple-500/20 transition-all" />
                  <div className="flex items-center justify-between relative z-10">
                    <div className="space-y-1">
                      <p className="text-[10px] font-black text-purple-400 uppercase tracking-widest"><SourceLabel text={"Wallet Balance"} /></p>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <CoinIcon className="w-6 h-6" />
                          <span className="text-3xl font-black text-white tracking-tight">{displayWallet.available}</span>
                        </div>
                        {displayWallet.blocked && (
                          <span className="rounded-full border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                            {regionLabels.debt}: {displayWallet.debt}
                          </span>
                        )}
                        {userRole === 'PLAYER' && (
                          <>
                            <div className="w-px h-8 bg-white/10 mx-2" />
                            <div className="flex items-center gap-2">
                              <Gem className="w-6 h-6 text-purple-400" />
                              <span className="text-3xl font-black text-white tracking-tight">{userDiamonds}</span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="w-6 h-6 text-gray-500 group-hover:translate-x-1 transition-transform" />
                  </div>
                </GlassCard>

                {/* Main Menu */}
                <div className="space-y-2">

                  <div className="grid grid-cols-1 gap-2">
                    <button
                      onClick={() => navigateTo('PURCHASE_HISTORY')}
                      className="w-full flex items-center justify-between p-5 bg-white/5 rounded-[24px] border border-white/10 hover:bg-white/10 active:scale-[0.99] transition-all group"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-blue-500/10 flex items-center justify-center text-blue-400 group-hover:scale-110 transition-transform">
                          <FileText className="w-6 h-6" />
                        </div>
                        <div className="text-start">
                          <p className="font-bold text-white"><SourceLabel text={"Purchase History"} /></p>
                        </div>
                      </div>
                      <ChevronRight className="w-5 h-5 text-gray-600 group-hover:translate-x-1 transition-transform" />
                    </button>

                    {userRole === 'PLAYER' ? (
                      <button
                        onClick={() => navigateTo('PLAYER_CENTER')}
                        className="w-full flex items-center justify-between p-5 bg-gradient-to-r from-purple-600/20 to-transparent rounded-[24px] border border-purple-500/30 hover:bg-purple-600/20 active:scale-[0.99] transition-all group"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-2xl bg-purple-600 flex items-center justify-center text-white group-hover:scale-110 transition-transform shadow-[0_0_15px_rgba(168,85,247,0.4)]">
                            <BarChart3 className="w-6 h-6" />
                          </div>
                          <div className="text-start">
                            <p className="font-bold text-white"><SourceLabel text={"Player Center"} /></p>
                          </div>
                        </div>
                        <ChevronRight className="w-5 h-5 text-purple-400 group-hover:translate-x-1 transition-transform" />
                      </button>
                    ) : (
                      <button
                        onClick={() => navigateTo('APPLY_PLAYER')}
                        className="w-full flex items-center justify-between p-5 bg-gradient-to-r from-purple-600/20 to-transparent rounded-[24px] border border-purple-500/30 hover:bg-purple-600/20 active:scale-[0.99] transition-all group"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-2xl bg-purple-600 flex items-center justify-center text-white group-hover:scale-110 transition-transform shadow-[0_0_15px_rgba(168,85,247,0.4)]">
                            <Zap className="w-6 h-6 fill-current" />
                          </div>
                          <div className="text-start">
                            <p className="font-bold text-white"><SourceLabel text={"Become a Player"} /></p>
                            <p className="text-[10px] text-purple-400 font-black uppercase tracking-widest"><SourceLabel text={"Earn Diamonds Now"} /></p>
                          </div>
                        </div>
                        <ChevronRight className="w-5 h-5 text-purple-400 group-hover:translate-x-1 transition-transform" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Secondary Menu */}
                <div className="space-y-2">
                  <div className="space-y-1">
                    {[
                      { icon: GearIcon, label: 'Settings', color: 'text-gray-400', action: () => navigateTo('SETTINGS') },
                      { icon: UserPlus, label: 'New Users', color: 'text-purple-400', action: () => navigateTo('NEW_USERS') },
                      { icon: Ban, label: 'Blacklist', color: 'text-red-400', action: () => navigateTo('SETTINGS_BLACKLIST') },
                      { icon: HelpCircle, label: 'Feedback', color: 'text-blue-400', action: () => navigateTo('FEEDBACK') },
                    ].map((item) => (
                      <button
                        key={item.label}
                        onClick={item.action}
                        className="w-full flex items-center justify-between p-5 hover:bg-white/5 rounded-2xl transition-all group"
                      >
                        <div className="flex items-center gap-4">
                          <item.icon className={`w-5 h-5 ${item.color}`} />
                          <span className="font-bold text-gray-300"><SourceLabel text={item.label} /></span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-gray-600 group-hover:translate-x-1 transition-transform" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Status Selection Modal */}
              <AnimatePresence>
                {showStatusModal && (
                  <div className="fixed inset-0 z-[100] flex items-end justify-center px-6 pb-12">
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      onClick={() => setShowStatusModal(false)}
                      className="absolute inset-0 bg-black/60 backdrop-blur-sm"
                    />
                    <motion.div
                      initial={{ y: '100%' }}
                      animate={{ y: 0 }}
                      exit={{ y: '100%' }}
                      className="w-full max-w-md bg-[#1a1225] rounded-[32px] p-6 relative z-10 border border-white/10 shadow-2xl"
                    >
                      <div className="w-12 h-1.5 bg-white/10 rounded-full mx-auto mb-6" />
                      <h3 className="text-lg font-bold text-white mb-6 text-center"><SourceLabel text={"Adjust Status"} /></h3>
                      <div className="grid grid-cols-1 gap-3">
                        {[
                          { id: 'ONLINE', label: 'Online', color: 'bg-purple-500', icon: <div className="w-2 h-2 rounded-full bg-purple-500" /> },
                          { id: 'OFFLINE', label: 'Offline', color: 'bg-gray-500', icon: <div className="w-2 h-2 rounded-full bg-gray-500" /> },
                          { id: 'PLAYING', label: 'Playing', color: 'bg-blue-500', icon: <div className="w-2 h-2 rounded-full bg-blue-500" /> },
                          { id: 'RESTING', label: 'Resting', color: 'bg-yellow-500', icon: <div className="w-2 h-2 rounded-full bg-yellow-500" /> },
                        ].map((status) => (
                          <button
                            key={status.id}
                            onClick={() => {
                              setUserStatus(status.id as any);
                              setShowStatusModal(false);
                            }}
                            className={`flex items-center justify-between p-4 rounded-2xl border transition-all ${
                              userStatus === status.id
                                ? 'bg-purple-600/20 border-purple-500/50 text-white'
                                : 'bg-white/5 border-white/5 text-gray-400 hover:bg-white/10'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              {status.icon}
                              <span className="font-bold"><SourceLabel text={status.label} /></span>
                            </div>
                            {userStatus === status.id && <CheckCircle2 className="w-5 h-5 text-purple-400" />}
                          </button>
                        ))}
                      </div>
                      <button
                        onClick={() => setShowStatusModal(false)}
                        className="w-full py-4 mt-6 bg-white/5 rounded-2xl text-sm font-bold text-gray-400 hover:bg-white/10 transition-all"
                      ><SourceLabel text={"Cancel"} /></button>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>
            </motion.div>
  );
}
