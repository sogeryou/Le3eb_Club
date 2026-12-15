import { intlLocale } from '../i18n/format';
import { SourceLabel } from './SourceLabel';
import { useSourceCopy } from '../i18n/sourceCopy';
import { ArrowLeft, ChevronRight, UserPlus, BarChart3, File, Gamepad2, Gem, Star } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { FlatRow, FlatRows, ProgressBar } from '../components/ui/FlatRows';
import { useApp } from '../app/AppContext';
import { AuthModal } from '../components/auth/AuthModal';
import { useState, type ReactNode } from 'react';
import { businessApi } from '../services/businessApi';
import type { PlayerRanking } from '@shared/types';
import { LEVEL_TIERS } from '../../backend/policy/leveling';
import { periodStart } from './PlayerReviewPages';
import { useActiveSessionGuard } from './useActiveSessionGuard';

export function EmptyFeature({ title, tabs = [], children }: { title: string; tabs?: string[]; children?: ReactNode }) {
  const localizeStatic = useSourceCopy();
 const app = useApp();
 return <section className="min-h-screen bg-[#0f071a] pb-24">
  <header className="sticky top-0 z-30 bg-[#0f071a]/80 backdrop-blur-xl border-b border-white/10 p-6 flex items-center gap-4"><button aria-label={localizeStatic("Back", "رجوع")} onClick={app.handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 rounded-xl bg-white/5 border border-white/10"><ArrowLeft className="w-5 h-5 rtl:rotate-180"/></button><h1 className="text-xl font-bold">{title}</h1></header>
  <div className="p-6 space-y-6">{tabs.length > 0 && <div className="flex gap-3 rounded-2xl bg-white/5 border border-white/10 p-2">{tabs.map(tab => <span key={tab} className="flex-1 p-3 text-center text-xs font-bold text-purple-300">{tab}</span>)}</div>}
   <div className="rounded-[32px] bg-white/5 border border-white/10 p-10 text-center space-y-4"><BarChart3 className="w-12 h-12 mx-auto text-purple-400"/><p className="font-bold">{localizeStatic("No data available", "لا توجد بيانات متاحة")}</p><p className="text-sm text-gray-400">{localizeStatic("This feature is not available yet. No estimated statistics or rewards are shown.", "هذه الميزة غير متاحة بعد. لا توجد إحصاءات أو مكافآت تقديرية.")}</p></div>{children}
  </div></section>;
}
export { CompanionLevelDashboard, TaskCenter, LevelBenefits, DecayExplainerModal } from './PlayerLevelPages';
export { IncomeReview, CustomerReview } from './PlayerReviewPages';

export function IcebreakerPoolView({ onBack }: { onBack: () => void }) {
  const localizeStatic = useSourceCopy();
 return <section className="min-h-screen bg-[#0f071a] pb-20">
  <header className="sticky top-0 z-30 grid grid-cols-[1fr_auto_1fr] items-center border-b border-white/10 bg-[#0f071a]/80 px-6 py-4 backdrop-blur-xl">
   <button type="button" aria-label={localizeStatic("Back", "رجوع")} onClick={onBack} className="grid size-10 place-items-center justify-self-start rounded-xl border border-white/10 bg-white/5">
    <ArrowLeft className="size-5 rtl:rotate-180" aria-hidden="true"/>
   </button>
   <h1 className="text-xl font-bold">{localizeStatic("New Users", "مستخدمون جدد")}</h1>
  </header>
  <div className="space-y-6 p-6">
   <div className="flex gap-4 rounded-3xl border border-purple-500/20 bg-purple-500/10 p-6">
    <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-purple-600 text-white"><UserPlus className="size-6" aria-hidden="true"/></span>
    <div>
     <h2 className="text-sm font-black">{localizeStatic("Icebreaker Pool", "الترحيب بالمستخدمين")}</h2>
     <p className="mt-1 text-xs leading-relaxed text-gray-400">{localizeStatic("Say hi to new users.", "رحّب بالمستخدمين الجدد.")}</p>
    </div>
   </div>
   <p className="px-2 text-sm text-gray-400">{localizeStatic("No new users to show.", "لا يوجد مستخدمون جدد لعرضهم.")}</p>
  </div>
 </section>;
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
