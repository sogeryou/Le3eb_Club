import { IdLabel } from '../../components/IdLabel';
import { CountLabel } from '../../i18n/count';
import { useI18n } from '../../i18n/I18nProvider';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { SourceLabel } from '../SourceLabel';
import { ResilientImage } from '../../components/ResilientImage';
import React, { useState } from 'react';
import { UserPlus, ChevronRight, Check, ChevronDown, Zap, HelpCircle, Gem, FileText, BarChart3, Ban, Flag, Wallet, Gamepad2, Moon, Users, Bookmark, type LucideIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { BottomSheet, SheetAction } from '../../components/ui/BottomSheet';
import { FlatRow } from '../../components/ui/FlatRows';
import { GearIcon } from '../../components/GearIcon';
import { useRegionCopy, walletDisplayState } from '../../components/RegionChangePanel';
import { MyReportsDialog } from '../MyReportsDialog';
import { CoinIcon, FlatRows, flatRowClass } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

type UserStatus = 'ONLINE' | 'OFFLINE' | 'PLAYING' | 'RESTING';

const statusOptions: readonly { id: UserStatus; label: [string, string] }[] = [
  { id: 'ONLINE', label: ['Online', 'متصل'] },
  { id: 'OFFLINE', label: ['Offline', 'غير متصل'] },
  { id: 'PLAYING', label: ['Playing', 'يلعب الآن'] },
  { id: 'RESTING', label: ['Resting', 'في استراحة'] },
];

/** Status marks from the prototype: a green dot, a grey ring, a blue gamepad and an amber moon. */
function StatusIcon({ status }: { status: string }) {
  if (status === 'PLAYING') return <Gamepad2 aria-hidden="true" className="size-3.5 shrink-0 text-sky-400" />;
  if (status === 'RESTING') return <Moon aria-hidden="true" className="size-3.5 shrink-0 text-warn" />;
  return <span aria-hidden="true" className={`size-[9px] shrink-0 rounded-full ${status === 'ONLINE' ? 'bg-ok' : 'ring-2 ring-inset ring-ink-3'}`} />;
}

/** One flat menu row: icon, title (optional second line), optional value, chevron. */
function MeRow({ icon: Icon, tone = 'text-ink', label, detail, ariaLabel, onClick, children }: {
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
        className={`${flatRowClass} active:bg-surface-1`}>
        <Icon aria-hidden="true" className={`size-6 shrink-0 ${tone}`} strokeWidth={1.8} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink"><SourceLabel text={label} /></span>
          {detail && <span className="block truncate text-[13.5px] text-ink-2"><SourceLabel text={detail} /></span>}
        </span>
        {children}
        <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-ink-3 rtl:rotate-180" />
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
  const { t } = useI18n();
  const [showReports, setShowReports] = useState(false);
  const regionLabels = useRegionCopy();
  const displayWallet = walletDisplayState(wallet);
  return (
            <motion.div
              key="me"
              className="bg-canvas pb-5"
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
                      <h1 className="laeeb-nickname min-w-0 text-[19px] font-semibold leading-tight text-ink">
                        <button type="button" onClick={openMyProfile} className="relative -my-2.5 block min-h-11 max-w-full truncate text-start"><bdi>{userProfile.name}</bdi></button>
                      </h1>
                      {!isAuthenticated && <button className="relative min-h-11 shrink-0 text-sm font-bold text-brand-ink" onClick={() => openAuthModal()}>{localizeStatic("Login / Sign up", "تسجيل الدخول / إنشاء حساب")}</button>}
                    </div>
                    <div className="mt-1 flex min-w-0 items-center gap-2 text-[13.5px] text-ink-2">
                      <span className="min-w-0 truncate" title={authUser?.id}>
                        <IdLabel value={authUser?.id ?? '—'} />
                      </span>
                      <button type="button" onClick={() => setShowStatusModal(true)} aria-haspopup="dialog"
                        className="relative -my-[9px] inline-flex min-h-11 min-w-11 shrink-0 items-center rounded-full focus-visible:outline-2 focus-visible:outline-brand-ink">
                        <span className="inline-flex h-[26px] items-center gap-1.5 whitespace-nowrap rounded-full bg-surface-1 px-2.5 text-[12.5px] font-semibold text-ink-2">
                          <StatusIcon status={userStatus} />
                          {localizeStatic(...(statusOptions.find(status => status.id === userStatus) ?? statusOptions[1]).label)}
                          <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" />
                        </span>
                      </button>
                    </div>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-ink-3 rtl:rotate-180" />
                </div>

                {isAuthenticated && <div className="flex flex-wrap gap-x-[18px] px-4 pb-1.5 text-[13px] text-ink-2">
                  <button type="button" className="-my-3 min-h-11 min-w-11" onClick={() => { setContactsTab('FOLLOWERS'); navigateTo('CONTACTS'); }}>
                    <strong className="text-ink"><LocalizedNumber value={followersOfMe.size} /></strong> <CountLabel noun="Followers" arabic="متابعون" />
                  </button>
                  <button type="button" className="-my-3 min-h-11 min-w-11" onClick={() => { setContactsTab('FOLLOWING'); navigateTo('CONTACTS'); }}>
                    <strong className="text-ink"><LocalizedNumber value={followedEPals.size} /></strong> <CountLabel noun="Following" arabic="يتابع" />
                  </button>
                </div>}

                <FlatRows className="mt-2">
                  <MeRow icon={Wallet} label="Wallet Balance" ariaLabel={localizeStatic("Wallet", "المحفظة")} onClick={() => navigateTo('WALLET')}>
                    <span className="flex shrink-0 items-center gap-2 text-[15px] font-bold text-ink">
                      <span className="inline-flex items-center gap-1">
                        <CoinIcon className="size-3.5" />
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
                  {/* Not in the v4 prototype, which has no place for saved posts; kept next to the user's other lists. */}
                  <MeRow icon={Bookmark} label="My Favourites"
                    onClick={() => isAuthenticated ? navigateTo('COMMUNITY_FAVORITES') : openAuthModal(t('auth.loginRequiredFeature'))} />
                  {userRole === 'PLAYER'
                    ? <MeRow icon={BarChart3} label="Player Center" onClick={() => navigateTo('PLAYER_CENTER')} />
                    : <MeRow icon={Zap} tone="text-brand-ink" label="Become a Player" detail="Earn Diamonds Now" onClick={() => navigateTo('APPLY_PLAYER')} />}
                  {/* Agency Center sits beside Player Center and is open to every signed-in user. */}
                  <MeRow icon={Users} label={t('agency.center')} onClick={() => navigateTo('AGENCY_CENTER')} />
                </FlatRows>

                <FlatRows className="mt-3.5">
                  <MeRow icon={GearIcon} label="Settings" onClick={() => navigateTo('SETTINGS')} />
                  {/* Only approved companions greet new users; the server refuses everyone else. */}
                  {userRole === 'PLAYER' && <MeRow icon={UserPlus} label="New Users" onClick={() => navigateTo('NEW_USERS')} />}
                  <MeRow icon={Ban} tone="text-red-400" label="Blacklist" onClick={() => navigateTo('SETTINGS_BLACKLIST')} />
                  {/* The report list needs a session, like the rows around it: a guest gets the sign-in prompt. */}
                  <MeRow icon={Flag} label="My reports"
                    onClick={() => isAuthenticated ? setShowReports(true) : openAuthModal(t('auth.loginRequiredFeature'))} />
                  <MeRow icon={HelpCircle} label="Feedback" onClick={() => navigateTo('FEEDBACK')} />
                </FlatRows>
              </div>

              <BottomSheet open={showStatusModal} onClose={() => setShowStatusModal(false)} title={localizeStatic("Adjust Status", "تغيير الحالة")}>
                <FlatRows>
                  {statusOptions.map(status => (
                    <FlatRow key={status.id} current={userStatus === status.id}
                      leading={<span className="grid w-4 shrink-0 place-items-center"><StatusIcon status={status.id} /></span>}
                      title={localizeStatic(...status.label)}
                      trailing={userStatus === status.id ? <Check aria-hidden="true" className="size-6 shrink-0 text-brand-ink" /> : <span />}
                      onClick={() => {
                        setUserStatus(status.id);
                        setShowStatusModal(false);
                      }} />
                  ))}
                </FlatRows>
                <div className="px-4 pt-3">
                  <SheetAction tone="secondary" onClick={() => setShowStatusModal(false)}>{localizeStatic("Cancel", "إلغاء")}</SheetAction>
                </div>
              </BottomSheet>
              {showReports && isAuthenticated && <MyReportsDialog onClose={() => setShowReports(false)} />}
            </motion.div>
  );
}
