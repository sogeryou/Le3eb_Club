import { intlLocale } from '../i18n/format';
import { useI18n } from '../i18n/I18nProvider';
import { SourceLabel } from './SourceLabel';
import { useSourceCopy } from '../i18n/sourceCopy';
import { localizeServiceUnit } from '../i18n/serviceUnit';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Calendar, ChevronRight, Search, FileText, Gamepad2, MessageCircle, SlidersHorizontal, Star } from 'lucide-react';
import { useApp } from '../app/AppContext';
import type { OrderListSelection } from '../app/useAppState';
import { businessApi, type BusinessOrder, type BusinessReview } from '../services/businessApi';
import { ResilientImage } from '../components/ResilientImage';
import { GlassCard } from '../components/ui/GlassCard';
import { CoinIcon } from '../components/ui/CoinIcon';
import { CancelOrderDialog } from '../components/CancelOrderDialog';
import { reviewFeedbackLimit } from '@shared/reviews';
import { OrderCompletionActions } from '../views/OrderCompletionActions';

const orderFilters = {
 ALL: [],
 CREATED: ['CREATED', 'ACCEPTED'],
 IN_SERVICE: ['IN_SERVICE', 'AWAITING_COMPLETION', 'DISPUTED'],
 DISPUTED: ['DISPUTED'],
 COMPLETED: ['COMPLETED'],
} satisfies Record<NonNullable<OrderListSelection['status']>, BusinessOrder['status'][]>;
type OrderFilter = keyof typeof orderFilters;
const orderOwners = ['buyer', 'customer'] as const;

function displayStatus(order: BusinessOrder): BusinessOrder['status'] {
 const resolvedDispute = order.status === 'CANCELLED' && order.cancellationReason === 'ADMIN_CANCELLED' &&
  (order.serviceDisputedAt !== undefined || order.startException || order.disputeReason);
 return resolvedDispute ? 'COMPLETED' : order.status;
}

/** Source App.tsx PURCHASE_HISTORY / PLAYER_ORDERS / ORDER_DETAIL card structure, live API data. */
export function OriginalOrders({ embedded = false, mode = 'buyer' }: { embedded?: boolean; key?: string; mode?: 'buyer' | 'player' | 'detail' }) {
 const { locale: displayLocale } = useI18n();
  const localizeStatic = useSourceCopy();
 const app=useApp(); const ar=app.locale==='ar';
 const [orders,setOrders]=useState<BusinessOrder[]>([]), [reviews,setReviews]=useState<BusinessReview[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
 const [search,setSearch]=useState(''),[expanded,setExpanded]=useState(false),[showDates,setShowDates]=useState(false),[start,setStart]=useState(''),[end,setEnd]=useState('');
 const [reviewOrder,setReviewOrder]=useState<BusinessOrder|null>(null),[rating,setRating]=useState(5),[content,setContent]=useState('');
 const [reviewError, setReviewError] = useState('');
 const [cancelId, setCancelId] = useState<string>();
 const lock=useRef(false);
 const orderRevision = useRef(0);
 const player=mode==='player';
 const detail=mode==='detail';
 const selected=orders.find(order=>order.id===app.selectedOrder?.id);
 const { authToken, authUser, fetchWallet, fetchTransactions, orderListSelection, setOrderListSelection } = app;
 const isCompanion = !!authUser && (authUser.role === 'PLAYER' || app.myCompanion?.status === 'APPROVED');
 const selection = orderListSelection?.userId === authUser?.id ? orderListSelection : undefined;
 const ownerView = isCompanion ? selection?.owner ?? (player ? 'customer' : 'buyer') : 'buyer';
 const orderFilter = selection?.status ?? 'ALL';
 function updateSelection(changes: Omit<OrderListSelection, 'userId'>) {
  if (authUser) setOrderListSelection({ ...selection, ...changes, userId: authUser.id });
 }

 useEffect(()=>{
  let active=true;setOrders([]);setReviews([]);setLoading(true);setError('');
  if(!authToken){setLoading(false);return;}
  let snapshot: BusinessOrder[] = [];
  let polling = false;
  function applyOrders(rows: BusinessOrder[]) {
   if (rows.some(order => order.userId === authUser?.id && order.fundingStatus === 'RELEASED' &&
     snapshot.some(previous => previous.id === order.id && previous.fundingStatus === 'HELD'))) {
    void fetchWallet();
    void fetchTransactions();
   }
   snapshot = rows;
   setOrders([...rows].reverse());
  }
  Promise.all([businessApi.listOrders(authToken),detail ? businessApi.listReviews(authToken) : Promise.resolve([])])
   .then(([rows,feedback])=>{if(active){applyOrders(rows);setReviews(feedback);}})
   .catch(error=>{if(active)setError((error as Error).message);}).finally(()=>{if(active)setLoading(false);});
  async function refreshOrders() {
   if (!authToken || polling || lock.current || document.visibilityState === 'hidden') return;
   const version = orderRevision.current;
   polling = true;
   try {
    const rows = await businessApi.listOrders(authToken);
    if (active && !lock.current && version === orderRevision.current) applyOrders(rows);
   } catch {
    // Keep the last known state while the next refresh retries.
   } finally { polling = false; }
  }
  const timer = window.setInterval(refreshOrders, 4_000);
  document.addEventListener('visibilitychange', refreshOrders);
  window.addEventListener('focus', refreshOrders);
  return()=>{
   active=false;
   window.clearInterval(timer);
   document.removeEventListener('visibilitychange', refreshOrders);
   window.removeEventListener('focus', refreshOrders);
  };
 },[authToken,authUser?.id,fetchWallet,fetchTransactions,revision,detail]);

 async function changeOrder(order: BusinessOrder, action: 'accept' | 'start' | 'reject' | 'cancel' = 'cancel') {
  if (!authToken || lock.current) return;
  lock.current = true;
  orderRevision.current += 1;
  setBusy(true);
  setError('');
  try {
   const updated = await businessApi.updateOrder(authToken, order.id, action);
   setOrders(rows => rows.map(row => row.id === updated.id ? { ...row, ...updated } : row));
   await fetchWallet();
   await fetchTransactions();
  } catch (error) {
   const code = (error as Error).message;
   const message = code === 'ORDER_INVALID_TRANSITION'
    ? (localizeStatic("The order status changed. Check the latest update.", "تغيّرت حالة الطلب، تحقق من آخر تحديث.")) : code;
   setError(message);
  } finally { lock.current = false; setBusy(false); }
 }
 const label=(status:string)=>({CREATED:localizeStatic("Pending", "قيد الانتظار"),ACCEPTED:localizeStatic("Awaiting start", "بانتظار البدء"),IN_SERVICE:localizeStatic("Ongoing", "جارٍ التنفيذ"),AWAITING_COMPLETION:localizeStatic("Awaiting confirmation", "بانتظار تأكيد المشتري"),COMPLETED:localizeStatic("Completed", "مكتمل"),CANCELLED:localizeStatic("Cancelled", "ملغي"),DISPUTED:localizeStatic("Disputing", "قيد النزاع")}[status]??status);
 const open=(order:BusinessOrder)=>{app.setSelectedOrder({id:order.id,epalId:order.companionId,serviceName:order.serviceName,status:'PENDING',price:order.totalPrice,timestamp:order.createdAt??0});app.navigateTo('ORDER_DETAIL');};
 const chat=(order:BusinessOrder)=>app.navigateTo('IM_DETAIL',{orderId:order.id});
 const reviewed=(order:BusinessOrder)=>reviews.find(review=>review.orderId===order.id);
 const selectedReview = selected && reviewed(selected);
 const reviewAuthor = selectedReview?.userId === authUser?.id ? authUser : selected?.peer;
 const buyerView = selected?.userId === authUser?.id;
 const peerRole = buyerView ? (localizeStatic("Companion", "الرفيق")) : (localizeStatic("Buyer", "المشتري"));
 const displayUnit = localizeServiceUnit(selected?.serviceUnit || 'hour', app.locale);
 const visibleStatuses: readonly BusinessOrder['status'][] = orderFilters[orderFilter];
 const filtered=orders.filter(order=>{
  const status = displayStatus(order);
  if (status === 'CANCELLED') return false;
  if ((order.userId === authUser?.id) !== (ownerView === 'buyer')) return false;
  if (orderFilter !== 'ALL' && !visibleStatuses.includes(status)) return false;
  if(search&&!`${order.serviceName} ${order.id}`.toLocaleLowerCase(intlLocale(displayLocale)).includes(search.toLocaleLowerCase(intlLocale(displayLocale))))return false;
  if(start&&(!order.createdAt||order.createdAt<new Date(start).getTime()))return false;
  if(end&&(!order.createdAt||order.createdAt>new Date(end).getTime()+86400000))return false;
  return true;
 });
 const closedLabels = {
   REJECTED: localizeStatic("Declined", "مرفوض"), ACCEPT_TIMEOUT: undefined,
   START_TIMEOUT: undefined, COMPANION_STOPPED: localizeStatic("Stopped", "متوقف"),
   CANCELLED: undefined, ADMIN_CANCELLED: undefined,
 };
 const amount = (value: number, unitLabel?: string) => <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
   <bdi>{value}</bdi><span className="inline-flex" role="img" aria-label={localizeStatic("Coins", "عملة")}><CoinIcon /></span>{unitLabel && <bdi>/ {unitLabel}</bdi>}
 </span>;
 const status = (order: BusinessOrder) => {
  const orderStatus = displayStatus(order);
  return <span className={`inline-flex items-center self-start shrink-0 whitespace-nowrap rounded-md bg-purple-500/20 px-2 py-1 text-[10px] leading-4 font-black text-purple-300 ${ar ? '' : 'uppercase tracking-widest'}`}>
     {orderStatus === 'CANCELLED' && order.cancellationReason
       ? closedLabels[order.cancellationReason] || label('CANCELLED') : label(orderStatus)}
   </span>;
 };
 if (reviewOrder) {
  const dismiss = () => { setReviewOrder(null); window.scrollTo(0, 0); };
  return <section className="min-h-dvh bg-[#0f071a]">
   <header className="grid grid-cols-[1fr_auto_1fr] items-center border-b border-white/10 px-4 py-4 sm:px-6">
    <button type="button" aria-label={localizeStatic("Back", "رجوع")} disabled={busy} onClick={dismiss} className="grid size-11 place-items-center justify-self-start rounded-xl border border-white/10 bg-white/5"><ArrowLeft className="size-5 rtl:rotate-180" aria-hidden="true" /></button>
    <h1 className="text-center text-lg font-bold">{localizeStatic("Rate this service", "تقييم الخدمة")}</h1>
   </header>
   <form className="mx-auto flex max-w-md flex-col gap-5 px-5 py-6" onSubmit={async event => {
    event.preventDefault();
    if (!authToken || lock.current || !content.trim()) return;
    lock.current = true;
    setBusy(true);
    setReviewError('');
    try {
     const review = await businessApi.createReview(authToken, reviewOrder.id, rating, content.trim());
     setReviews(rows => [...rows, review]);
     dismiss();
    } catch {
     setReviewError(localizeStatic("Could not submit your review. Try again.", "تعذر إرسال التقييم. حاول مجدداً."));
    } finally { lock.current = false; setBusy(false); }
   }}>
    <div className="flex items-center gap-3">
     <ResilientImage kind="avatar" src={selected?.peer?.avatarUrl} className="size-11 shrink-0 rounded-full object-cover" />
     <div className="min-w-0">
      {selected?.peer?.username && <p className="laeeb-nickname break-words font-bold"><bdi>{selected.peer.username}</bdi></p>}
      <p className="text-sm text-gray-400"><bdi>{reviewOrder.serviceName}</bdi></p>
     </div>
    </div>
    <fieldset>
     <legend className="sr-only">{localizeStatic("Star rating", "التقييم بالنجوم")}</legend>
     <div className="flex justify-center gap-2">
      {[1, 2, 3, 4, 5].map(value => <label key={value} className="relative grid size-11 cursor-pointer place-items-center rounded-lg focus-within:outline-2 focus-within:outline-purple-400">
       <input type="radio" name="rating" value={value} aria-label={localizeStatic("{0} out of 5", "{0} من 5", {0: value})} checked={value === rating} onChange={() => setRating(value)} disabled={busy} className="sr-only" />
       <Star className={`size-7 ${value <= rating ? 'fill-purple-400 text-purple-400' : 'text-gray-500'}`} aria-hidden="true" />
      </label>)}
     </div>
    </fieldset>
    <div>
     <label htmlFor="order-review-feedback" className="block text-sm font-semibold">{localizeStatic("Your feedback", "تعليقك")}</label>
     <textarea id="order-review-feedback" aria-describedby="order-review-count" required maxLength={reviewFeedbackLimit} value={content} onChange={event => setContent(event.target.value)}
      disabled={busy} className="mt-2 block min-h-28 w-full rounded-xl border border-white/10 bg-white/5 p-3" />
     <p id="order-review-count" dir="ltr" className="mt-1 text-end text-xs tabular-nums text-gray-400">{content.length} / {reviewFeedbackLimit}</p>
    </div>
    {reviewError && <p role="alert" className="text-sm text-red-300">{reviewError}</p>}
    <button type="submit" disabled={busy || !content.trim()} className="rounded-xl bg-purple-600 p-3 font-bold disabled:opacity-50">{localizeStatic("Submit Review", "إرسال التقييم")}</button>
    <button type="button" disabled={busy} onClick={dismiss} className="min-h-11 text-center text-sm font-bold text-gray-300">{localizeStatic("Skip", "تخطّي")}</button>
   </form>
  </section>;
 }
 return <section key={detail?'order_detail':player?'player_orders':'purchase_history'} className={embedded ? "pt-2" : `min-h-screen bg-[#0f071a] p-6 pb-20 ${detail ? 'space-y-6' : 'space-y-3'}`}>
  {!embedded&&<header className={`sticky top-0 z-40 backdrop-blur-md bg-[#0f071a]/80 -mx-6 px-6 py-4 border-b border-white/5 items-center ${expanded&&!detail?'flex gap-2':'grid grid-cols-[1fr_auto_1fr]'}`}>
   <button aria-label={localizeStatic("Back", "رجوع")} onClick={app.handleBack} className="grid size-11 shrink-0 place-items-center justify-self-start rounded-xl border border-white/10 bg-white/5"><ArrowLeft className="w-5 h-5 rtl:rotate-180"/></button>
   {expanded&&!detail?<input autoFocus aria-label={localizeStatic("Search orders", "بحث الطلبات")} value={search} onChange={event=>setSearch(event.target.value)} placeholder={localizeStatic("Search orders…", "بحث الطلبات…")} className="flex-1 min-w-0 bg-white/5 rounded-xl p-3"/>:<h1 className="text-center text-lg font-bold sm:text-xl">{detail?(localizeStatic("Order Details", "تفاصيل الطلب")):player?(localizeStatic("My Order", "طلبات اللاعب")):(localizeStatic("Purchase History", "سجل المشتريات"))}</h1>}
   {!detail&&<div className="flex shrink-0 justify-self-end"><button aria-label={localizeStatic("Search orders", "بحث الطلبات")} onClick={()=>setExpanded(value=>!value)} className="p-1.5 text-gray-400 sm:p-2"><Search className="w-5 h-5"/></button><button aria-label={localizeStatic("Filter dates", "تصفية التاريخ")} onClick={()=>setShowDates(value=>!value)} className="p-1.5 text-gray-400 sm:p-2"><Calendar className="w-5 h-5"/></button></div>}
  </header>}
  {loading&&<p role="status" className="text-gray-400">{localizeStatic("Loading orders…", "جارٍ تحميل الطلبات…")}</p>}
  {error&&<p role="alert" className="text-red-300">{error} <button onClick={()=>setRevision(value=>value+1)} className="underline">{localizeStatic("Retry", "إعادة المحاولة")}</button></p>}
  {detail?selected&&<>
   <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl overflow-hidden p-6 space-y-6">
    <div className="flex items-center gap-3">
     <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-purple-600/20"><Gamepad2 className="size-6 text-purple-400" aria-hidden="true" /></div>
     <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
      <h2 className="text-lg font-black"><bdi>{selected.gameName || selected.serviceName}</bdi></h2>
      <p className="mt-1 text-[10px] text-gray-400"><bdi>{selected.id}</bdi></p>
     </div>
     {status(selected)}
    </div>
    <div className="flex items-center gap-3 border-t border-white/5 pt-5">
     <ResilientImage kind="avatar" src={selected.peer?.avatarUrl} className="size-10 shrink-0 rounded-full object-cover" />
     <div className="min-w-0 flex-1">
      <p className="text-xs text-gray-400">{peerRole}</p>
      {selected.peer?.username && <p className="laeeb-nickname truncate text-sm font-bold"><bdi>{selected.peer.username}</bdi></p>}
      <p className="break-all text-[10px] text-gray-400"><SourceLabel text={"ID"} /><bdi>{selected.peer?.id ?? (buyerView ? selected.companionId : selected.userId)}</bdi></p>
     </div>
     <button type="button" aria-label={localizeStatic("Chat", "محادثة")} onClick={()=>chat(selected)} className="grid size-11 shrink-0 place-items-center rounded-xl border border-purple-400/20 bg-purple-500/10 text-purple-300 hover:bg-purple-500/20 focus-visible:outline-2 focus-visible:outline-purple-400"><MessageCircle className="size-5" aria-hidden="true" /></button>
    </div>
    <div className="pt-6 border-t border-white/5 space-y-3">{[
     [localizeStatic("Service Name", "اسم الخدمة"),selected.serviceName],
     [localizeStatic("Order Time", "وقت الطلب"),selected.createdAt?new Date(selected.createdAt).toLocaleString(intlLocale(app.locale)):'—'],
     [localizeStatic("Unit Price", "سعر الوحدة"),amount(selected.unitPrice, displayUnit)],[localizeStatic("Quantity", "الكمية"),selected.quantity],
     [selected.fundingStatus === 'RELEASED' ? (localizeStatic("Refunded", "المبلغ المُعاد")) : (localizeStatic("Total Amount", "المجموع")),amount(selected.totalPrice)],
     ...(selected.startedAt === undefined ? [] : [[localizeStatic("Service started", "وقت بدء الخدمة"), new Date(selected.startedAt).toLocaleString(intlLocale(app.locale))]]),
    ].map(([key,value])=><div key={String(key)} className="flex justify-between gap-3"><span className="shrink-0 text-xs font-medium text-gray-400">{key}</span><span className="min-w-0 text-end text-sm font-bold [overflow-wrap:anywhere]">{typeof value === 'string' ? <bdi>{value}</bdi> : value}</span></div>)}</div>
   </div>
   <div className="space-y-3">
    {selected.status === 'CREATED' && !buyerView && selected.companionId === app.myCompanion?.id && <>
      <button disabled={busy} type="button" className="w-full rounded-2xl bg-purple-600 py-4 font-bold" onClick={() => void changeOrder(selected, 'accept')}>{localizeStatic("Accept", "قبول")}</button>
      <button disabled={busy} type="button" className="w-full rounded-2xl border border-white/10 bg-white/5 py-4 font-bold" onClick={() => void changeOrder(selected, 'reject')}>{localizeStatic("Decline", "رفض")}</button>
    </>}
    {selected.status === 'ACCEPTED' && <>
      {(buyerView ? selected.buyerStartConfirmedAt : selected.companionStartConfirmedAt)
        ? <p role="status" className="text-center text-sm text-gray-300">{localizeStatic("Waiting for the other participant to confirm.", "بانتظار تأكيد الطرف الآخر.")}</p>
        : <button disabled={busy} type="button" className="w-full rounded-2xl bg-purple-600 py-4 font-bold" onClick={() => void changeOrder(selected, 'start')}>{localizeStatic("Confirm start", "تأكيد البدء")}</button>}
      <button disabled={busy} type="button" className="w-full rounded-2xl border border-white/10 bg-white/5 py-4 font-bold" onClick={() => setCancelId(selected.id)}>{localizeStatic("Cancel Order", "إلغاء الطلب")}</button>
      <CancelOrderDialog ar={ar} busy={busy} open={cancelId === selected.id} onDismiss={() => setCancelId(undefined)}
        onConfirm={() => {setCancelId(undefined); void changeOrder(selected);}}/>
    </>}
    {authToken && <OrderCompletionActions key={selected.id} order={selected} buyer={buyerView}
      companion={selected.companionId === app.myCompanion?.id} token={authToken} ar={ar} onChange={updated => {
       orderRevision.current += 1;
       setOrders(rows => rows.map(row => row.id === updated.id ? { ...row, ...updated } : row));
       void fetchWallet(); void fetchTransactions();
       if (buyerView && updated.status === 'COMPLETED' && !selectedReview) {
        setRating(5); setContent(''); setReviewError('');
        setReviewOrder(updated);
        window.scrollTo(0, 0);
       }
      }} />}
    {selected.status === 'CREATED' && buyerView && <>
     <button type="button" aria-haspopup="dialog" disabled={busy} onClick={() => setCancelId(selected.id)}
      className="w-full py-5 rounded-2xl border border-white/10 bg-white/5 font-black">{localizeStatic("Cancel Order", "إلغاء الطلب")}</button>
     <CancelOrderDialog ar={ar} busy={busy} open={cancelId === selected.id}
      onDismiss={() => setCancelId(undefined)}
      onConfirm={() => {
       setCancelId(undefined);
       void changeOrder(selected);
      }} />
    </>}
    {selectedReview && (buyerView || selectedReview.status === 'APPROVED') && <GlassCard className="space-y-3 p-4">
     <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
       <ResilientImage kind="avatar" src={reviewAuthor?.avatarUrl} className="size-10 shrink-0 rounded-full object-cover" />
       <div className="min-w-0">
        <p className="laeeb-nickname truncate text-sm font-bold"><bdi>{reviewAuthor?.username || (localizeStatic("Buyer", "المشتري"))}</bdi></p>
        <div className="flex gap-0.5" role="img" aria-label={localizeStatic("{0} out of 5", "{0} من 5", {0: selectedReview.rating})}>
         {[0,1,2,3,4].map(index => <Star key={index} aria-hidden="true" className={`size-3 ${index < selectedReview.rating ? 'fill-current text-yellow-500' : 'text-gray-700'}`} />)}
        </div>
       </div>
      </div>
      {selectedReview.createdAt > 0 && <time className="shrink-0 text-[10px] font-bold text-gray-400">{new Date(selectedReview.createdAt).toLocaleDateString(intlLocale(app.locale))}</time>}
     </div>
     {selectedReview.content && <p dir="auto" className="whitespace-pre-wrap break-words text-sm italic text-gray-400">“{selectedReview.content}”</p>}
    </GlassCard>}
   </div>
  </>:<>
   {showDates&&<div className="grid grid-cols-2 gap-4 p-4 bg-white/5 rounded-2xl border border-white/10"><label className="text-xs text-gray-400">{localizeStatic("Start Date", "من")}<input aria-label={localizeStatic("Start Date")} type="date" value={start} onChange={event=>setStart(event.target.value)} className="w-full p-3 rounded-xl bg-[#0f071a] text-white"/></label><label className="text-xs text-gray-400">{localizeStatic("End Date", "إلى")}<input aria-label={localizeStatic("End Date")} type="date" value={end} onChange={event=>setEnd(event.target.value)} className="w-full p-3 rounded-xl bg-[#0f071a] text-white"/></label></div>}
   <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-white/10 pb-2">
    <div role="group" aria-label={localizeStatic("Order ownership", "جهة الطلب")} className="flex min-w-0 items-center gap-2">
     {(isCompanion ? orderOwners : orderOwners.slice(0, 1)).map(value => <button key={value} type="button"
       aria-pressed={ownerView === value} onClick={() => updateSelection({ owner: value })}
       className={`min-h-11 rounded-lg px-2.5 py-2 text-start text-xs font-bold sm:text-sm ${ownerView === value ? 'bg-purple-500/20 text-purple-100' : 'text-gray-400 hover:text-white'}`}>
       {value === 'buyer' ? (localizeStatic("My Orders", "طلباتي")) : (localizeStatic("Customer Orders", "طلبات العملاء"))}
     </button>)}
    </div>
    <div className="relative max-w-full">
     <SlidersHorizontal aria-hidden="true" className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-purple-300"/>
     <select aria-label={localizeStatic("Order status", "حالة الطلب")} value={orderFilter} onChange={event=>updateSelection({ status: event.target.value as OrderFilter })}
       className="min-h-11 max-w-full rounded-lg border border-white/10 bg-[#1a1025] pe-2 ps-7 text-xs font-semibold text-white">
      {(Object.keys(orderFilters) as OrderFilter[]).map(value => <option key={value} value={value}>
       {value === 'ALL' ? (localizeStatic("All", "الكل")) : label(value)}
      </option>)}
     </select>
    </div>
   </div>
   <div className="divide-y divide-white/10">{filtered.map(order => (
    <article key={order.id}>
     <button type="button" onClick={() => open(order)}
      className="flex min-h-14 w-full items-center gap-2 px-1 py-2.5 text-start hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-purple-400">
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
       <span className="block text-sm font-bold"><bdi>{order.serviceName}</bdi></span>
       <span className="block text-[10px] text-gray-400">{order.createdAt ? new Date(order.createdAt).toLocaleString(intlLocale(app.locale)) : '—'}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
       {status(order)}
       <ChevronRight className="size-4 shrink-0 text-gray-400 rtl:rotate-180" aria-hidden="true" />
      </span>
     </button>
    </article>
   ))}</div>
   {!loading&&!error&&!filtered.length&&<div className="flex flex-col items-center py-20 space-y-4 text-gray-500"><FileText className="w-16 h-16"/><p className="font-bold">{localizeStatic("No orders found", "لا توجد طلبات")}</p></div>}
  </>}
 </section>;
}
