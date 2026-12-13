import { useEffect, useState } from 'react';
import { apiUrl, readJsonResponse } from '@shared/apiClient';
import { regions, type Region, type RegionAssetSnapshot, type RegionChangeRequest } from '@shared/regions';
import { useI18n } from '../i18n/I18nProvider';

export const regionCopy = {
  // Keep these operation-specific labels in the same locale contract as consent.
  en: { title: 'Community region', current: 'Current region', target: 'Target region', reason: 'Reason', submit: 'Request region change',
    walletSplit: (purchased: string, gifted: string) => `Purchased ${purchased} · Gifted ${gifted}`,
    debtLine: (debt: string) => `You owe ${debt} coins. New top-ups repay it automatically; spending is paused until then.`,
    names: { ar: 'Arabic region', tr: 'Turkish region', en: 'International region' },
    walletPurchased: 'Purchased coins', walletGifted: 'Gifted coins', giftedFirst: 'Gifted coins are spent first.',
    purchasedDebt: 'Purchased coin debt',
    spendingPaused: 'Spending paused',
    autoRepay: 'New top-ups automatically repay this debt first.',
    debtBlocked: 'Spending is blocked until the negative purchased balance is repaid (including gifted coins).',
    defaultFallback: 'Default region assigned · awaiting review',
    operationsNotice: 'After approval, purchased coins are kept and gifted coins are cleared. Unwithdrawn diamonds are cleared on approval only with the user’s explicit waiver; existing prerequisites still apply. Requests with unfinished orders cannot be approved.',
    reviewDiamonds: 'Unwithdrawn diamonds · cleared on approval with explicit waiver',
    purchased: 'Purchased coins · kept', gifted: 'Gifted coins · cleared', diamonds: 'Diamonds', orders: 'Unfinished orders',
    notice: 'Purchased coins stay with you. Gifted coins will be permanently cleared. Finish or cancel and refund all orders first. Settle or withdraw diamonds, or explicitly waive them. Your history stays available.',
    consent: 'I understand that gifted coins will be permanently cleared when approved.', waive: 'I explicitly give up all diamonds shown above when this request is approved.',
    approved: 'Approved', rejected: 'Rejected', expired: 'Expired', pending: 'Pending operations review', refresh: 'Refresh assets', failed: 'Could not complete this action. Refresh assets and check orders, withdrawals, consent and permissions.',
    admin: 'Region review', approve: 'Approve', reject: 'Reject', unplaced: 'Awaiting placement', place: 'Confirm placement', dismiss: 'Keep current region', all: 'All regions', none: 'No pending reviews', snapshot: 'User consent snapshot', live: 'Actual assets now',
    pages: 'Review pages', previous: 'Previous', next: 'Next',
    clearGifts: 'Region change · gifted coins cleared', clearDiamonds: 'Region change · waived diamonds cleared',
    status: 'Status', reviewNote: 'Review reason', requestNote: 'User reason', history: 'Request history' },
  ar: { title: 'منطقة المجتمع', current: 'المنطقة الحالية', target: 'المنطقة المطلوبة', reason: 'السبب', submit: 'طلب تغيير المنطقة',
    walletSplit: (purchased: string, gifted: string) => `مشتراة ${purchased} · هدايا ${gifted}`,
    debtLine: (debt: string) => `عليك ${debt} عملة مستحقة. يُسدَّد تلقائيًا من الشحن الجديد، والإنفاق متوقف حتى السداد.`,
    names: { ar: 'المنطقة العربية', tr: 'المنطقة التركية', en: 'المنطقة الدولية' },
    walletPurchased: 'العملات المشتراة', walletGifted: 'عملات الهدايا', giftedFirst: 'تُستهلك عملات الهدايا أولًا.',
    purchasedDebt: 'مديونية العملات المشتراة',
    spendingPaused: 'تم إيقاف الإنفاق',
    autoRepay: 'سيُستخدم أي شحن جديد تلقائيًا لسداد العجز أولًا.',
    debtBlocked: 'يُمنع الإنفاق حتى سداد المديونية (بما في ذلك عملات الهدايا).',
    defaultFallback: 'تم تعيين المنطقة الافتراضية · بانتظار المراجعة',
    operationsNotice: 'بعد الموافقة تُحفظ العملات المشتراة وتُحذف عملات الهدايا. يُصفّر الألماس غير المسحوب عند الموافقة فقط بعد تنازل المستخدم الصريح، مع بقاء الشروط المسبقة الحالية. لا يمكن الموافقة على تغيير المنطقة مع وجود طلبات غير مكتملة.',
    reviewDiamonds: 'ألماس غير مسحوب · يُصفّر عند الموافقة بعد التنازل الصريح',
    purchased: 'عملات مشتراة · تُحفظ', gifted: 'عملات هدية · تُحذف', diamonds: 'الألماس', orders: 'طلبات غير مكتملة',
    notice: 'تُحفظ العملات المشتراة. تُحذف عملات الهدايا نهائيًا. أكمل الطلبات أو ألغها مع استردادها أولًا. سوِّ الألماس أو اسحبه أو تنازل عنه صراحةً. يبقى سجلك محفوظًا.',
    consent: 'أفهم أن عملات الهدايا ستُحذف نهائيًا عند الموافقة.', waive: 'أتنازل صراحةً عن جميع الألماس المعروض أعلاه عند الموافقة على هذا الطلب.',
    approved: 'تمت الموافقة', rejected: 'مرفوض', expired: 'منتهي الصلاحية', pending: 'بانتظار مراجعة الإدارة', refresh: 'تحديث الأرصدة', failed: 'تعذّر إكمال الإجراء. حدّث الأرصدة وتحقّق من الطلبات والسحب والموافقة والصلاحيات.',
    admin: 'مراجعة المنطقة', approve: 'موافقة', reject: 'رفض', unplaced: 'بانتظار تحديد المنطقة', place: 'تأكيد المنطقة', dismiss: 'الاحتفاظ بالمنطقة الحالية', all: 'كل المناطق', none: 'لا توجد مراجعات معلّقة', snapshot: 'الأرصدة التي وافق عليها المستخدم', live: 'الأرصدة الفعلية الآن',
    pages: 'صفحات المراجعة', previous: 'السابق', next: 'التالي',
    clearGifts: 'تغيير المنطقة · حذف عملات الهدايا', clearDiamonds: 'تغيير المنطقة · حذف الألماس المتنازل عنه',
    status: 'الحالة', reviewNote: 'سبب القرار', requestNote: 'سبب المستخدم', history: 'سجل الطلبات' },
  tr: { title: 'Topluluk bölgesi', current: 'Mevcut bölge', target: 'Hedef bölge', reason: 'Gerekçe', submit: 'Bölge değişikliği iste',
    walletSplit: (purchased: string, gifted: string) => `Satın alınan ${purchased} · Hediye ${gifted}`,
    debtLine: (debt: string) => `${debt} jeton borcunuz var. Yeni yüklemeler borcu otomatik kapatır; o zamana kadar harcama durur.`,
    names: { ar: 'Arapça bölgesi', tr: 'Türkçe bölgesi', en: 'Uluslararası bölge' },
    walletPurchased: 'Satın alınan jeton', walletGifted: 'Hediye jeton', giftedFirst: 'Önce hediye jetonlar harcanır.',
    purchasedDebt: 'Satın alınan jeton borcu',
    spendingPaused: 'Harcama durduruldu',
    autoRepay: 'Yeni yüklemeler önce otomatik olarak borcunuzu kapatmak için kullanılır.',
    debtBlocked: 'Borç kapatılana kadar tüm harcamalar engellidir (hediye jetonlar dahil).',
    defaultFallback: 'Varsayılan bölge atandı · inceleme bekleniyor',
    operationsNotice: 'Onaydan sonra satın alınan jetonlar korunur ve hediye jetonlar silinir. Çekilmemiş elmaslar onayda yalnızca kullanıcının açık feragatiyle sıfırlanır; mevcut ön koşullar geçerlidir. Tamamlanmamış sipariş varsa istek onaylanamaz.',
    reviewDiamonds: 'Çekilmemiş elmas · onayda açık feragatle sıfırlanır',
    purchased: 'Satın alınan jeton · korunur', gifted: 'Hediye jeton · silinir', diamonds: 'Elmas', orders: 'Tamamlanmamış siparişler',
    notice: 'Satın alınan jetonlar korunur. Hediye jetonlar kalıcı olarak silinir. Önce tüm siparişleri tamamlayın veya iptal edip iade edin. Elmasları kapatın, çekin veya açıkça vazgeçin. Geçmişiniz korunur.',
    consent: 'Onaylandığında hediye jetonların kalıcı olarak silineceğini anlıyorum.', waive: 'Bu istek onaylandığında yukarıda gösterilen tüm elmaslarımdan açıkça vazgeçiyorum.',
    approved: 'Onaylandı', rejected: 'Reddedildi', expired: 'Süresi doldu', pending: 'Operasyon incelemesi bekleniyor', refresh: 'Bakiyeleri yenile', failed: 'İşlem tamamlanamadı. Bakiyeleri yenileyin; siparişleri, çekimleri, onayı ve yetkileri kontrol edin.',
    admin: 'Bölge incelemesi', approve: 'Onayla', reject: 'Reddet', unplaced: 'Bölge ataması bekleniyor', place: 'Bölgeyi doğrula', dismiss: 'Mevcut bölgeyi koru', all: 'Tüm bölgeler', none: 'Bekleyen inceleme yok', snapshot: 'Kullanıcının onayladığı bakiyeler', live: 'Şu anki gerçek bakiyeler',
    pages: 'İnceleme sayfaları', previous: 'Önceki', next: 'Sonraki',
    clearGifts: 'Bölge değişikliği · hediye jetonlar silindi', clearDiamonds: 'Bölge değişikliği · vazgeçilen elmaslar silindi',
    status: 'Durum', reviewNote: 'Karar gerekçesi', requestNote: 'Kullanıcı gerekçesi', history: 'İstek geçmişi' },
} as const;
export function useRegionCopy() { const { locale } = useI18n(); return regionCopy[locale === 'ar' || locale === 'tr' ? locale : 'en']; }
export function walletDisplayState(wallet: { balance?: number; giftedBalance?: number; purchasedBalance?: number; purchasedDebt?: number } | null | undefined) {
  const gifted = Math.max(0, wallet?.giftedBalance ?? 0);
  const purchased = wallet?.purchasedBalance ?? ((wallet?.balance ?? 0) - gifted);
  const debt = wallet?.purchasedDebt ?? (purchased < 0 ? -purchased : 0);
  const available = debt > 0 ? 0 : (wallet?.balance ?? 0);
  return { available, purchased, gifted, debt, blocked: debt > 0 };
}
export function formatPurchasedDebtNotice(locale: string, debt?: number): string {
  const amount = typeof debt === 'number' && Number.isFinite(debt) && debt > 0 ? debt : undefined;
  if (locale === 'ar') {
    return amount !== undefined
      ? `بسبب الاسترداد، يوجد عجز قدره ${amount} في العملات المشتراة. تم إيقاف جميع عمليات الإنفاق (بما في ذلك عملات الهدايا) حتى سداد العجز.`
      : 'بسبب الاسترداد، رصيد العملات المشتراة بالسالب. تم إيقاف جميع عمليات الإنفاق (بما في ذلك عملات الهدايا) حتى سداد العجز.';
  }
  if (locale === 'tr') {
    return amount !== undefined
      ? `İade nedeniyle satın alınan jeton bakiyenizde ${amount} açık var. Açık kapatılana kadar tüm harcamalar (hediye jetonlar dahil) durduruldu.`
      : 'İade nedeniyle satın alınan jeton bakiyeniz eksiye düştü. Açık kapatılana kadar tüm harcamalar (hediye jetonlar dahil) durduruldu.';
  }
  return amount !== undefined
    ? `Due to a refund, your purchased coins are short by ${amount}. All spending (including gifted coins) is paused until repaid.`
    : 'Due to a refund, your purchased coin balance is negative. All spending (including gifted coins) is paused until repaid.';
}
export function regionStatus(status: RegionChangeRequest["status"], c: ReturnType<typeof useRegionCopy>) {
  return ({ PENDING: c.pending, APPROVED: c.approved, REJECTED: c.rejected, EXPIRED: c.expired })[status];
}
export async function regionCall<T>(token: string, path: string, body?: object): Promise<T> {
  return readJsonResponse<T>(await fetch(apiUrl(path), { method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }));
}
export function RegionAssets({ assets, operations = false }: { assets: RegionAssetSnapshot; operations?: boolean }) {
  const c = useRegionCopy();
  const hasDebt = assets.purchasedCoins < 0;
  return <div className="space-y-2">
    <dl className="grid grid-cols-2 gap-3 text-sm">
      {[[c.purchased, assets.purchasedCoins, hasDebt], [c.gifted, assets.giftedCoins, false], [operations ? c.reviewDiamonds : c.diamonds, assets.diamonds, false], [c.orders, assets.activeOrders.length, false]]
        .map(([label, value, danger]) => <div className={`rounded-xl p-3 ${danger ? 'border border-rose-400/40 bg-rose-500/15' : 'bg-white/5'}`} key={String(label)}><dt className={danger ? 'text-rose-200' : 'text-gray-300'}>{label}</dt><dd className={`mt-1 text-xl font-bold ${danger ? 'text-rose-200' : ''}`}>{value}</dd></div>)}
    </dl>
    {hasDebt && <p className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">{c.purchasedDebt}: {-assets.purchasedCoins} · {c.debtBlocked}</p>}
  </div>;
}
export const regionFieldClass = 'block w-full rounded-xl border border-white/20 bg-[#1a0b2e] p-3 text-white';
export const regionButtonClass = 'min-h-11 rounded-xl bg-purple-600 px-4 py-2 font-bold disabled:opacity-40';
type Snapshot = { region: Region | null; reviewPending: boolean; assets: RegionAssetSnapshot; pendingRequest: RegionChangeRequest | null; history: RegionChangeRequest[] };
export function RegionChangePanel({ token }: { token: string }) {
  const c = useRegionCopy();
  const [data, setData] = useState<Snapshot>(); const [target, setTarget] = useState<Region>('tr');
  const [reason, setReason] = useState(''); const [consent, setConsent] = useState(false); const [waive, setWaive] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(false);
  const load = () => regionCall<Snapshot>(token, '/api/regions/me').then(value => { setData(value); setConsent(false); setWaive(false); });
  useEffect(() => { let active = true; void regionCall<Snapshot>(token, '/api/regions/me').then(value => { if (active) { setData(value); setTarget(regions.find(r => r !== value.region) ?? 'en'); } }).catch(() => { if (active) setError(true); }); return () => { active = false; }; }, [token]);
  return <section className="space-y-4" aria-label={c.title}>
    {error && <p role="alert">{c.failed}</p>}
    {data && <><p>{c.current}: <strong>{data.region ? c.names[data.region] : c.unplaced}</strong></p><RegionAssets assets={data.assets} />
      <p className="text-sm leading-relaxed text-amber-200">{c.notice}</p>
      {data.pendingRequest ? <p role="status">{c.pending}: {c.names[data.pendingRequest.target]}</p> : <form className="space-y-4" onSubmit={event => {
        event.preventDefault(); if (busy) return; setBusy(true); setError(false);
        void regionCall(token, '/api/regions/change-requests', { target, reason, waiveDiamonds: waive, acknowledgedAssetLoss: consent, expectedRevision: data.assets.revision })
          .then(load).catch(() => setError(true)).finally(() => setBusy(false));
      }}>
        <label className="block">{c.target}<select className={regionFieldClass} value={target} onChange={event => setTarget(event.target.value as Region)}>{regions.filter(r => r !== data.region).map(r => <option key={r} value={r}>{c.names[r]}</option>)}</select></label>
        <label className="block">{c.reason}<textarea className={regionFieldClass} required maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
        <label className="flex gap-3 text-sm"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />{c.consent}</label>
        {data.assets.diamonds > 0 && <label className="flex gap-3 text-sm"><input type="checkbox" checked={waive} onChange={event => setWaive(event.target.checked)} />{c.waive}</label>}
        <button className={regionButtonClass} disabled={busy || !consent || !reason.trim()}>{c.submit}</button>
      </form>}
      <button className="min-h-11 underline" type="button" disabled={busy} onClick={() => { setError(false); void load().catch(() => setError(true)); }}>{c.refresh}</button>
      {!!data.history.length && <div className="space-y-2"><h3>{c.history}</h3>{data.history.map(r => <p key={r.id}>{c.names[r.target]} · {regionStatus(r.status, c)} {r.reviewReason}</p>)}</div>}
    </>}
  </section>;
}
