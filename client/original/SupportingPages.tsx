import { intlLocale } from '../i18n/format';
import { SourceLabel } from './SourceLabel';
import { useSourceCopy } from '../i18n/sourceCopy';
import { ChevronRight, BarChart3, File, Gamepad2, Gem, Star } from 'lucide-react';
import { FlatRow, FlatRows, ProgressBar } from '../components/ui/FlatRows';
import { useApp } from '../app/AppContext';
import { AuthModal } from '../components/auth/AuthModal';
import { PageHeader } from '../components/PageHeader';
import { useState, type ReactNode } from 'react';
import { businessApi } from '../services/businessApi';
import type { PlayerRanking } from '@shared/types';
import { LEVEL_TIERS } from '../../backend/policy/leveling';
import { periodStart } from './PlayerReviewPages';
import { useActiveSessionGuard } from './useActiveSessionGuard';
import { SettingsSubPage } from './presentationPrimitives';

export function EmptyFeature({ title, tabs = [], children }: { title: string; tabs?: string[]; children?: ReactNode }) {
  const localizeStatic = useSourceCopy();
 const app = useApp();
 return <section className="min-h-screen bg-[#0f071a] pb-24">
  <PageHeader sticky title={title} onBack={app.handleBack} />
  {tabs.length > 0 && <div className="mx-4 flex rounded-xl bg-white/5 p-[3px]">{tabs.map(tab => <span key={tab} className="flex-1 px-2 py-2.5 text-center text-sm font-semibold text-gray-400">{tab}</span>)}</div>}
  <div className="px-[30px] py-14 text-center text-[15px] text-gray-400">
   <p className="pb-1 text-base font-bold text-white">{localizeStatic("No data available", "لا توجد بيانات متاحة")}</p>
   <p>{localizeStatic("This feature is not available yet. No estimated statistics or rewards are shown.", "هذه الميزة غير متاحة بعد. لا توجد إحصاءات أو مكافآت تقديرية.")}</p>
  </div>
  {children}
 </section>;
}
export { CompanionLevelDashboard, TaskCenter, LevelBenefits, DecayExplainerModal } from './PlayerLevelPages';
export { IncomeReview, CustomerReview } from './PlayerReviewPages';

export function IcebreakerPoolView({ onBack }: { onBack: () => void }) {
  const localizeStatic = useSourceCopy();
 return <SettingsSubPage flush title={localizeStatic("New Users", "مستخدمون جدد")} onBack={onBack}>
  <h2 className="px-4 pb-1.5 pt-[18px] text-[13px] font-semibold text-gray-400">{localizeStatic("Icebreaker Pool", "الترحيب بالمستخدمين")}</h2>
  <p className="px-4 text-[13px] text-gray-400">{localizeStatic("Say hi to new users.", "رحّب بالمستخدمين الجدد.")}</p>
  <p className="px-[30px] py-14 text-center text-base font-bold text-white">{localizeStatic("No new users to show.", "لا يوجد مستخدمون جدد لعرضهم.")}</p>
 </SettingsSubPage>;
}
export function OriginalAuthModal() {
 const app=useApp(); return <AuthModal show={app.showAuthModal} onClose={()=>app.setShowAuthModal(false)} authMode={app.authMode} setAuthMode={app.setAuthMode} authLoginMethod={app.authLoginMethod} setAuthLoginMethod={app.setAuthLoginMethod} authEmail={app.authEmail} setAuthEmail={app.setAuthEmail} authPassword={app.authPassword} setAuthPassword={app.setAuthPassword} authEmailCode={app.authEmailCode} setAuthEmailCode={app.setAuthEmailCode} authCodeCooldown={app.authCodeCooldown} authCodeSending={app.authCodeSending} authUsername={app.authUsername} setAuthUsername={app.setAuthUsername} authStatus={app.authStatus} onSendEmailCode={app.handleSendAuthEmailCode} onSubmit={app.handleAuthSubmit} t={app.t}/>;
}

export function OriginalPlayerCenter({ ranking }: { ranking?: PlayerRanking | null }) {
  const localizeStatic = useSourceCopy();
 const { authUser, handleBack, locale, navigateTo, transactions } = useApp();
 const nextLevel = ranking && LEVEL_TIERS.find(tier => tier.level === ranking.level + 1);
 const ledger = transactions.filter(entry => entry.userId === authUser?.id);
 const start = periodStart('WEEK');
 const weeklyIncome = ledger.length
  ? ledger.reduce((total, entry) => entry.type === 'INCOME' && entry.timestamp >= start ? total + entry.amount : total, 0)
  : ranking?.weeklyStats.totalIncome;
 const entries = [
  { route: 'PLAYER_ORDERS', label: localizeStatic("Customer Orders", "طلبات العملاء"), Icon: File },
  { route: 'PLAYER_SERVICES', label: localizeStatic("Game Services", "خدمات الألعاب"), Icon: Gamepad2 },
  { route: 'INCOME_REVIEW', label: localizeStatic("Income Review", "مراجعة الدخل"), Icon: BarChart3 },
  { route: 'CUSTOMER_REVIEW', label: localizeStatic("Customer Review", "تقييمات العملاء"), Icon: Star },
 ] as const;
 return <section className="min-h-screen bg-[#0f071a] pb-20">
  <PageHeader title={localizeStatic("Player Center", "مركز اللاعب")} onBack={handleBack} sticky />
  <button type="button" onClick={() => navigateTo('COMPANION_LEVEL_DASHBOARD')}
   className="mx-4 mb-3 mt-2 block w-[calc(100%-2rem)] rounded-2xl bg-white/[0.05] p-4 text-start hover:bg-white/[0.08]">
   <span className="flex items-center justify-between text-[13px] text-gray-400">
    {localizeStatic("Player Level", "مستوى اللاعب")}<ChevronRight className="size-[18px] rtl:rotate-180" aria-hidden="true"/>
   </span>
   <span className="mt-1 flex items-end justify-between gap-3">
    <span className="min-w-0">
     <span className="text-[44px] font-extrabold leading-none tracking-tight">{ranking ? <><SourceLabel text={"LV."} /> {ranking.level}</> : '—'}</span>
     {nextLevel && <span className="ms-1.5 text-gray-500"><SourceLabel text={"/ LV."} />{nextLevel.level}</span>}
    </span>
    <span className="shrink-0 text-end">
     <span className="block text-xs text-gray-400">{localizeStatic("Weekly Income", "الدخل الأسبوعي")}</span>
     <span className="inline-flex items-center gap-1 font-bold text-sky-400">
      <Gem className="size-3.5" aria-hidden="true"/><bdi>{weeklyIncome?.toLocaleString(intlLocale(locale)) ?? '—'}</bdi>
     </span>
    </span>
   </span>
   <ProgressBar className="mt-3" percent={ranking ? 100 * ranking.score / (nextLevel?.scoreMin || ranking.score || 1) : 0} />
  </button>
  <FlatRows>
   {entries.map(({route, label, Icon}) => <FlatRow key={route} onClick={() => navigateTo(route)}
    leading={<Icon className="size-6 shrink-0" strokeWidth={1.8} aria-hidden="true"/>} title={label} />)}
  </FlatRows>
 </section>;
}
export function OriginalWithdraw() { const copy = useSourceCopy(); return <EmptyFeature title={copy('Withdraw Diamonds', 'سحب الماس')}/>; }
export function OriginalExchange() { const copy = useSourceCopy(); return <EmptyFeature title={copy('Exchange Diamonds', 'تحويل الماس')}/>; }

export function OriginalAvatarUpload({onUploaded}: {onUploaded: (url: string)=>void}) {
 const copy = useSourceCopy();
 const {authToken,authUser,setAuthUser,notify}=useApp(); const [busy,setBusy]=useState(false);
 const captureSession=useActiveSessionGuard();
 return <label className="absolute -bottom-2 -right-2 p-2 bg-purple-600 rounded-xl border-2 border-[#0f071a] shadow-xl cursor-pointer">
  <span>{busy?'…':'+'}</span><input aria-label={copy('Upload avatar', 'تحميل صورة شخصية')} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||!authToken} className="sr-only" onChange={async event=>{
   const file=event.target.files?.[0]; event.target.value=''; if(!file||!authToken||!authUser)return;setBusy(true);
   const stillCurrent=captureSession();
   try{const result=await businessApi.uploadAvatar(authToken,file);if(!stillCurrent())return;setAuthUser(current=>current?.id===authUser.id?{...current,avatarUrl:result.avatarUrl}:current);onUploaded(result.avatarUrl);notify(copy('Avatar updated.', 'تم تحديث الصورة.'));}catch(error){if(stillCurrent())notify((error as Error).message);}finally{if(stillCurrent())setBusy(false);}
  }}/></label>;
}
export function DiscoveryState() {
  const localizeStatic = useSourceCopy();
 const {discoveryStatus,reloadDiscovery}=useApp();
 if(discoveryStatus==='error')return <p role="alert" className="text-gray-300 pt-4">{localizeStatic("Could not load the directory.", "تعذر تحميل الدليل.")} <button onClick={reloadDiscovery} className="min-h-11 min-w-11 px-2 text-purple-300 underline">{localizeStatic("Retry", "إعادة المحاولة")}</button></p>;
 if(discoveryStatus==='loading')return <p role="status" className="text-gray-400 pt-4">{localizeStatic("Loading companions…", "جارٍ التحميل…")}</p>;
 return null;
}
