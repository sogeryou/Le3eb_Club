import { IdLabel } from '../../components/IdLabel';
import { CountLabel } from '../../i18n/count';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { SourceLabel } from '../SourceLabel';
import { ResilientImage } from '../../components/ResilientImage';
import React from 'react';
import { UserPlus, ChevronRight, CheckCircle2, ChevronDown, Zap, HelpCircle, Gem, FileText, BarChart3, Ban, Wallet, type LucideIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GearIcon } from '../../components/GearIcon';
import { useRegionCopy, walletDisplayState } from '../../components/RegionChangePanel';
import { FlatRows, flatRowClass } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

/** One flat menu row: icon, title (optional second line), optional value, chevron. */
function MeRow({ icon: Icon, tone = 'text-white', label, detail, ariaLabel, onClick, children }: {
  icon: LucideIcon;
  tone?: string;
  label: string;
  detail?: string;
  ariaLabel?: string;
  onClick: () => void;
  children?: React.ReactNode;
}) {
  return (
    <li>
      <button type="button" aria-label={ariaLabel} onClick={onClick}
        className={`${flatRowClass} active:bg-white/5`}>
        <Icon aria-hidden="true" className={`size-6 shrink-0 ${tone}`} strokeWidth={1.8} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-white"><SourceLabel text={label} /></span>
          {detail && <span className="block truncate text-[13.5px] text-gray-400"><SourceLabel text={detail} /></span>}
        </span>
        {children}
        <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-gray-500 rtl:rotate-180" />
      </button>
    </li>
  );
}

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
  const statusDot = userStatus === 'ONLINE' ? 'bg-emerald-400' : userStatus === 'PLAYING' ? 'bg-blue-400'
    : userStatus === 'RESTING' ? 'bg-yellow-400' : 'bg-gray-500';
  return (
            <motion.div
              key="me"
              className="bg-[#0f071a] pb-5"
            >
              <div className="relative z-10">
                {/* Profile row: the whole row opens the profile; the status chip opens the status sheet. */}
                <div className="relative flex items-center gap-3 px-4 pb-2.5 pt-1.5">
                  <button type="button" className="shrink-0 rounded-full after:absolute after:inset-0" onClick={openMyProfile}
                    aria-label={localizeStatic("My profile", "ملفي الشخصي")}>
                    <span className="block size-[68px] overflow-hidden rounded-full">
                      <ResilientImage kind="avatar" src={userProfile.avatarUrl} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    </span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h1 className="laeeb-nickname min-w-0 text-[19px] font-semibold leading-tight text-white">
                        <button type="button" onClick={openMyProfile} className="relative -my-2.5 block min-h-11 max-w-full truncate text-start"><bdi>{userProfile.name}</bdi></button>
                      </h1>
                      {!isAuthenticated && <button className="relative min-h-11 shrink-0 text-sm font-bold text-purple-300" onClick={() => openAuthModal()}>{localizeStatic("Login / Sign up", "تسجيل الدخول / إنشاء حساب")}</button>}
                    </div>
                    <div className="mt-1 flex min-w-0 items-center gap-2 text-[13.5px] text-gray-400">
                      <span className="min-w-0 truncate" title={authUser?.id}>
                        <IdLabel value={authUser?.id ?? '—'} />
                      </span>
                      <button type="button" onClick={() => setShowStatusModal(true)} aria-expanded={showStatusModal}
                        className="relative -my-[9px] inline-flex min-h-11 min-w-11 shrink-0 items-center rounded-full focus-visible:outline-2 focus-visible:outline-purple-400">
                        <span className="inline-flex h-[26px] items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[0.06] px-2.5 text-[12.5px] font-semibold text-gray-300">
                          <span aria-hidden="true" className={`size-[9px] shrink-0 rounded-full ${statusDot}`} />
                          {userStatus === 'ONLINE' ? (localizeStatic("Online", "متصل")) :
                            userStatus === 'PLAYING' ? (localizeStatic("Playing", "يلعب الآن")) :
                            userStatus === 'RESTING' ? (localizeStatic("Resting", "في استراحة")) :
                            (localizeStatic("Offline", "غير متصل"))}
                          <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" />
                        </span>
                      </button>
                    </div>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-gray-500 rtl:rotate-180" />
                </div>

                {isAuthenticated && <div className="flex flex-wrap gap-x-[18px] px-4 pb-1.5 text-[13px] text-gray-400">
                  <button type="button" className="-my-3 min-h-11 min-w-11" onClick={() => { setContactsTab('FOLLOWERS'); navigateTo('CONTACTS'); }}>
                    <strong className="text-white"><LocalizedNumber value={followersOfMe.size} /></strong> <CountLabel noun="Followers" arabic="متابعون" />
                  </button>
                  <button type="button" className="-my-3 min-h-11 min-w-11" onClick={() => { setContactsTab('FOLLOWING'); navigateTo('CONTACTS'); }}>
                    <strong className="text-white"><LocalizedNumber value={followedEPals.size} /></strong> <CountLabel noun="Following" arabic="يتابع" />
                  </button>
                </div>}

                <FlatRows className="mt-2">
                  <MeRow icon={Wallet} label="Wallet Balance" ariaLabel={localizeStatic("Wallet", "المحفظة")} onClick={() => navigateTo('WALLET')}>
                    <span className="flex shrink-0 items-center gap-2 text-[15px] font-bold text-white">
                      <span className="inline-flex items-center gap-1">
                        <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full bg-yellow-500 shadow-[inset_0_0_0_2px_rgba(0,0,0,0.14)]" />
                        <bdi><LocalizedNumber value={displayWallet.available} /></bdi>
                      </span>
                      {displayWallet.blocked && (
                        <span className="text-[12px] font-semibold text-rose-300">{regionLabels.debt}: <bdi><LocalizedNumber value={displayWallet.debt} /></bdi></span>
                      )}
                      {userRole === 'PLAYER' && (
                        <span className="inline-flex items-center gap-1 text-sky-400">
                          <Gem aria-hidden="true" className="size-3.5 shrink-0" />
                          <bdi><LocalizedNumber value={userDiamonds} /></bdi>
                        </span>
                      )}
                    </span>
                  </MeRow>
                  <MeRow icon={FileText} label="Purchase History" onClick={() => navigateTo('PURCHASE_HISTORY')} />
                  {userRole === 'PLAYER'
                    ? <MeRow icon={BarChart3} label="Player Center" onClick={() => navigateTo('PLAYER_CENTER')} />
                    : <MeRow icon={Zap} tone="text-purple-300" label="Become a Player" detail="Earn Diamonds Now" onClick={() => navigateTo('APPLY_PLAYER')} />}
                </FlatRows>

                <FlatRows className="mt-3.5">
                  <MeRow icon={GearIcon} label="Settings" onClick={() => navigateTo('SETTINGS')} />
                  <MeRow icon={UserPlus} label="New Users" onClick={() => navigateTo('NEW_USERS')} />
                  <MeRow icon={Ban} tone="text-red-400" label="Blacklist" onClick={() => navigateTo('SETTINGS_BLACKLIST')} />
                  <MeRow icon={HelpCircle} label="Feedback" onClick={() => navigateTo('FEEDBACK')} />
                </FlatRows>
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
