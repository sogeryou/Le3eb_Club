import { intlLocale } from '../i18n/format';
import { SourceLabel } from './SourceLabel';
import { useSourceCopy } from '../i18n/sourceCopy';
import { ArrowLeft, ChevronRight, UserPlus, BarChart3, FileText, Gamepad2, Gem, Users } from 'lucide-react';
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
  { route: 'PLAYER_ORDERS', label: localizeStatic("Customer Orders", "طلبات العملاء"), Icon: FileText, tone: 'bg-blue-500/10 text-blue-300' },
  { route: 'PLAYER_SERVICES', label: localizeStatic("Game Services", "خدمات الألعاب"), Icon: Gamepad2, tone: 'bg-purple-500/15 text-purple-300' },
  { route: 'INCOME_REVIEW', label: localizeStatic("Income Review", "مراجعة الدخل"), Icon: BarChart3, tone: 'bg-emerald-500/10 text-emerald-300' },
  { route: 'CUSTOMER_REVIEW', label: localizeStatic("Customer Review", "تقييمات العملاء"), Icon: Users, tone: 'bg-sky-500/10 text-sky-300' },
 ] as const;
 return <section className="min-h-screen bg-[#0f071a] px-6 pb-20">
  <header className="grid grid-cols-[1fr_auto_1fr] items-center py-5">
   <button type="button" aria-label={localizeStatic("Back", "رجوع")} onClick={handleBack} className="grid size-11 place-items-center justify-self-start rounded-xl border border-white/10 bg-white/5">
    <ArrowLeft className="size-5 rtl:rotate-180" aria-hidden="true"/>
   </button>
   <h1 className="text-center text-xl font-bold">{localizeStatic("Player Center", "مركز اللاعب")}</h1>
  </header>
  <div className="space-y-5">
   <button type="button" onClick={() => navigateTo('COMPANION_LEVEL_DASHBOARD')}
    className="w-full rounded-3xl border border-purple-400/30 bg-gradient-to-br from-purple-500/20 to-white/5 p-6 text-start hover:border-purple-400/60">
    <span className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-gray-400">
     {localizeStatic("Player Level", "مستوى اللاعب")}<ChevronRight className="size-4 text-purple-300 rtl:rotate-180" aria-hidden="true"/>
    </span>
    <span className="my-5 flex items-end justify-between gap-3">
     <span className="text-3xl font-black leading-none">{ranking ? `LV. ${ranking.level}` : '—'}
      {nextLevel && <span className="ms-2 text-xs text-gray-400"><SourceLabel text={"/ LV."} />{nextLevel.level}</span>}
     </span>
     <span className="text-end">
      <span className="block text-xs text-gray-400">{localizeStatic("Weekly Income", "الدخل الأسبوعي")}</span>
      <span className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold">
       <Gem className="size-4 text-purple-300" aria-hidden="true"/><bdi>{weeklyIncome?.toLocaleString(intlLocale(locale)) ?? '—'}</bdi>
      </span>
     </span>
    </span>
    <span className="block h-2 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
     {ranking && <span className="block h-full rounded-full bg-gradient-to-r from-purple-600 to-pink-500"
      style={{ width: `${Math.min(100, 100 * ranking.score / (nextLevel?.scoreMin || ranking.score || 1))}%` }}/>}
    </span>
   </button>
   <div className="space-y-3">
    {entries.map(({route, label, Icon, tone}) => <button key={route} type="button" onClick={() => navigateTo(route)}
      className="flex min-h-16 w-full items-center gap-3.5 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-start hover:bg-white/10">
     <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="size-5" aria-hidden="true"/></span>
     <span className="min-w-0 flex-1 font-bold">{label}</span>
     <ChevronRight className="size-4 shrink-0 text-gray-400 rtl:rotate-180" aria-hidden="true"/>
    </button>)}
   </div>
  </div>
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
