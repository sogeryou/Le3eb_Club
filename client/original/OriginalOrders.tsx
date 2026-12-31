import { IdLabel } from '../components/IdLabel';
import { intlLocale } from '../i18n/format';
import { useI18n } from '../i18n/I18nProvider';
import { useSourceCopy } from '../i18n/sourceCopy';
import { localizeServiceUnit, serviceQuantity } from '../i18n/serviceUnit';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Calendar, Check, ChevronRight, Copy, MessageSquare, Search, Star } from 'lucide-react';
import { useApp } from '../app/AppContext';
import type { OrderListSelection } from '../app/useAppState';
import { businessApi, type BusinessOrder, type BusinessReview, type OrderListFilter } from '../services/businessApi';
import { orderListFilter, orderTabStatuses, type OrderTab } from '../lib/orderList';
import { ResilientImage } from '../components/ResilientImage';
import { CoinIcon } from '../components/ui/CoinIcon';
import { CancelOrderDialog } from '../components/CancelOrderDialog';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { DateRangeSheet } from '../components/DateRangeSheet';
import { PageHeader } from '../components/PageHeader';
import { BottomSheet, SheetAction } from '../components/ui/BottomSheet';
import { dayRangeBounds, formatOrderTime } from '../lib/orderTime';
import { wordlistBlock, wordlistMessage } from '../i18n/wordlistCopy';
import { reviewFeedbackLimit } from '@shared/reviews';
import { autoConfirmDeadline, autoConfirmRefreshDelay } from '@shared/orderAutoConfirm';
import { restrictionMessage } from '../i18n/restrictionCopy';
import { OrderCompletionActions, orderActionBar, orderActionButton, orderActionButtons } from '../views/OrderCompletionActions';

const orderTabs = Object.keys(orderTabStatuses) as OrderTab[] satisfies NonNullable<OrderListSelection['status']>[];
const orderOwners = ['buyer', 'customer'] as const;
// Marks a failed first load; the message itself is written in the reader's language when shown.
const loadFailed = 'LOAD_FAILED';
const orderUnavailable = 'ORDER_UNAVAILABLE';
// A small grey caption above a block of the order page.
const sectionLabel = 'pb-1.5 pt-[18px] text-[13px] font-semibold text-ink-2';
const progressSteps = ['CREATED', 'ACCEPTED', 'IN_SERVICE', 'AWAITING_COMPLETION', 'COMPLETED'] as const;
// Orders per page of the list; the server allows at most 100 in one read.
const pageSize = 20;
const maxPage = 100;

/** A dispute that support closed by cancelling the order reads as completed; the stored status stays CANCELLED. */
function displayStatus(order: BusinessOrder): BusinessOrder['status'] {
 const resolvedDispute = order.status === 'CANCELLED' && order.cancellationReason === 'ADMIN_CANCELLED' &&
  (order.serviceDisputedAt !== undefined || order.startException || order.disputeReason);
 return resolvedDispute ? 'COMPLETED' : order.status;
}

/**
 * The one order list (My orders / Customer orders) behind Me > Purchase History,
 * Player Center > Customer orders and the Messages > Orders tab, plus the order page.
 */
export function OriginalOrders({ embedded = false, mode = 'buyer' }: { embedded?: boolean; key?: string; mode?: 'buyer' | 'player' | 'detail' }) {
 const { locale: displayLocale } = useI18n();
 const localizeStatic = useSourceCopy();
 const app=useApp(); const ar=app.locale==='ar';
 const [orders,setOrders]=useState<BusinessOrder[]>([]), [reviews,setReviews]=useState<BusinessReview[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
 const [nextCursor,setNextCursor]=useState<string|null>(null),[loadingMore,setLoadingMore]=useState(false),[moreFailed,setMoreFailed]=useState(false);
 const [search,setSearch]=useState(''),[query,setQuery]=useState(''),[expanded,setExpanded]=useState(false),[showDates,setShowDates]=useState(false),[dates,setDates]=useState({ start: '', end: '' });
 const [reviewOrder,setReviewOrder]=useState<BusinessOrder|null>(null),[rating,setRating]=useState(5),[content,setContent]=useState('');
 const [reviewError, setReviewError] = useState('');
 // The review text the server refused for its wording; the message under the box goes once the text changes.
 const [reviewTextBlocked, setReviewTextBlocked] = useState(false);
 // Whether this reader's reviews have been read: the order page offers a review only once it knows there is none.
 const [reviewsLoaded, setReviewsLoaded] = useState(false);
 const [cancelId, setCancelId] = useState<string>();
 const [declineId, setDeclineId] = useState<string>();
 const lock=useRef(false);
 const orderRevision = useRef(0);
 const player=mode==='player';
 const detail=mode==='detail';
 const selectedId = app.selectedOrder?.id;
 const selected=orders.find(order=>order.id===selectedId);
 const refresh = useRef<() => void>(() => {});
 const { authToken, authUser, fetchWallet, fetchTransactions, orderListSelection, setOrderListSelection } = app;
 const isCompanion = !!authUser && (authUser.role === 'PLAYER' || app.myCompanion?.status === 'APPROVED');
 const selection = orderListSelection?.userId === authUser?.id ? orderListSelection : undefined;
 const ownerView = isCompanion ? selection?.owner ?? (player ? 'customer' : 'buyer') : 'buyer';
 const orderFilter = selection?.status ?? 'ALL';
 // The list is filtered by the server (side, tab, dates and search) and read a page at a time;
 // this key changes whenever a different list is wanted. Messages > Orders has no search or dates.
 const listFilter: OrderListFilter = {
  ...orderListFilter(ownerView, orderFilter),
  ...(embedded ? {} : { ...dayRangeBounds(dates.start, dates.end), ...(query ? { q: query } : {}) }),
 };
 const listKey = JSON.stringify(listFilter);
 // What has been read so far, for the background refresh and the next page.
 const listed = useRef<{ rows: BusinessOrder[]; nextCursor: string | null }>({ rows: [], nextCursor: null });
 const sentinel = useRef<HTMLDivElement>(null);
 const loadMoreRef = useRef<() => void>(() => {});
 // Search as the user types, once they pause.
 useEffect(() => {
  const timer = window.setTimeout(() => setQuery(search.trim()), 300);
  return () => window.clearTimeout(timer);
 }, [search]);
 function updateSelection(changes: Omit<OrderListSelection, 'userId'>) {
  if (authUser) setOrderListSelection({ ...selection, ...changes, userId: authUser.id });
 }

 useEffect(() => {
  // Each entry opens on its own tab (Me: My orders, Player Center: Customer orders);
  // coming back from an order keeps what was chosen.
  if (!embedded && !detail && app.pageDirection === 'forward' && authUser) {
   setOrderListSelection({ userId: authUser.id, owner: player ? 'customer' : 'buyer' });
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);

 useEffect(()=>{
  let active=true;setOrders([]);setReviews([]);setReviewsLoaded(false);setLoading(true);setError('');setNextCursor(null);setMoreFailed(false);
  listed.current = { rows: [], nextCursor: null };
  if(!authToken){setLoading(false);return;}
  if(detail&&!selectedId){setLoading(false);return;}
  const filter = JSON.parse(listKey) as OrderListFilter;
  let snapshot: BusinessOrder[] = [];
  let polling = false;
  let paging = false;
  function show(rows: BusinessOrder[], cursor: string | null) {
   // Held coins came back (or were spent) when one of my held orders is no longer held, or has left this list.
   if (snapshot.some(previous => previous.userId === authUser?.id && previous.fundingStatus === 'HELD' &&
     rows.find(order => order.id === previous.id)?.fundingStatus !== 'HELD')) {
    void fetchWallet();
    void fetchTransactions();
   }
   snapshot = rows;
   listed.current = { rows, nextCursor: cursor };
   setOrders(rows);
   setNextCursor(cursor);
  }
  // The order page reads its one order; a list reads its first page, newest first.
  const first = (): Promise<{ items: BusinessOrder[]; nextCursor: string | null }> => detail
   ? businessApi.getOrder(authToken, selectedId!).then(order => ({ items: [order], nextCursor: null }))
   : businessApi.listOrderPage(authToken, { ...filter, limit: pageSize });
  Promise.all([first(),detail ? businessApi.listReviews(authToken) : Promise.resolve([])])
   .then(([page,feedback])=>{if(active){show(page.items, page.nextCursor);setReviews(feedback);setReviewsLoaded(detail);}})
   .catch((error: Error)=>{if(active)setError(detail && ['ORDER_NOT_FOUND', 'ORDER_FORBIDDEN'].includes(error.message) ? orderUnavailable : loadFailed);})
   .finally(()=>{if(active)setLoading(false);});
  // Keeps what is on screen current: the order, or every row read so far (up to the server's page limit).
  async function refreshOrders() {
   if (!authToken || polling || paging || lock.current || document.visibilityState === 'hidden') return;
   const version = orderRevision.current;
   const { rows: before, nextCursor: cursor } = listed.current;
   polling = true;
   try {
    if (detail) {
     const order = await businessApi.getOrder(authToken, selectedId!);
     if (active && !lock.current && version === orderRevision.current) show([order], null);
     return;
    }
    const limit = Math.min(maxPage, Math.max(pageSize, before.length));
    const page = await businessApi.listOrderPage(authToken, { ...filter, limit });
    if (!active || lock.current || version !== orderRevision.current || paging) return;
    // Rows past what one read can hold stay as they were, after the fresh ones.
    const fresh = new Set(page.items.map(order => order.id));
    const rest = before.length > limit ? before.slice(limit).filter(order => !fresh.has(order.id)) : [];
    show([...page.items, ...rest], rest.length ? cursor : page.nextCursor);
   } catch {
    // Keep the last known state while the next refresh retries.
   } finally { polling = false; }
  }
  // The next page, when the end of the list comes into view.
  async function loadMore() {
   const { rows, nextCursor: cursor } = listed.current;
   if (!authToken || detail || !cursor || paging) return;
   paging = true;
   setLoadingMore(true);
   setMoreFailed(false);
   try {
    const page = await businessApi.listOrderPage(authToken, { ...filter, limit: pageSize, cursor });
    if (!active) return;
    const seen = new Set(rows.map(order => order.id));
    show([...listed.current.rows, ...page.items.filter(order => !seen.has(order.id))], page.nextCursor);
   } catch (error) {
    if (!active) return;
    // The order the page was anchored on has left this list: read it again from the top.
    if ((error as Error).message === 'ORDER_FILTER_INVALID') setRevision(value => value + 1);
    else setMoreFailed(true);
   } finally {
    paging = false;
    if (active) setLoadingMore(false);
   }
  }
  refresh.current = () => { void refreshOrders(); };
  loadMoreRef.current = () => { void loadMore(); };
  const timer = window.setInterval(refreshOrders, 4_000);
  document.addEventListener('visibilitychange', refreshOrders);
  window.addEventListener('focus', refreshOrders);
  return()=>{
   active=false;
   refresh.current = () => {};
   loadMoreRef.current = () => {};
   window.clearInterval(timer);
   document.removeEventListener('visibilitychange', refreshOrders);
   window.removeEventListener('focus', refreshOrders);
  };
 },[authToken,authUser?.id,fetchWallet,fetchTransactions,revision,detail,selectedId,listKey]);

 // A waiting order confirms itself at its deadline: read it again then, counted on the server's clock from this read.
 const confirmDelay = detail && selected ? autoConfirmRefreshDelay(selected) : undefined;
 useEffect(() => {
  if (confirmDelay === undefined) return;
  const timer = window.setTimeout(() => refresh.current(), confirmDelay);
  return () => window.clearTimeout(timer);
 }, [confirmDelay, selected?.serverTime]);

 // Read the next page as the end of the list scrolls into view.
 useEffect(() => {
  const node = sentinel.current;
  if (!node || !nextCursor || loadingMore || moreFailed) return;
  const observer = new IntersectionObserver(entries => {
   if (entries.some(entry => entry.isIntersecting)) loadMoreRef.current();
  }, { rootMargin: '240px 0px' });
  observer.observe(node);
  return () => observer.disconnect();
 }, [nextCursor, loadingMore, moreFailed, orders.length]);

 /** Keeps the answer to an order action: the same view of the order that a read returns. */
 function applyUpdate(updated: BusinessOrder) {
  const rows = listed.current.rows.map(row => row.id === updated.id ? updated : row);
  listed.current = { ...listed.current, rows };
  setOrders(rows);
 }

 async function changeOrder(order: BusinessOrder, action: 'accept' | 'start' | 'reject' | 'cancel' = 'cancel') {
  if (!authToken || lock.current) return;
  lock.current = true;
  orderRevision.current += 1;
  setBusy(true);
  setError('');
  try {
   const updated = await businessApi.updateOrder(authToken, order.id, action);
   applyUpdate(updated);
   await fetchWallet();
   await fetchTransactions();
  } catch (error) {
   // Never show a raw error code or the browser's own network message.
   setError(restrictionMessage(displayLocale, error) ?? ((error as Error).message === 'ORDER_INVALID_TRANSITION'
    ? localizeStatic("The order status changed. Check the latest update.", "تغيّرت حالة الطلب، تحقق من آخر تحديث.")
    : localizeStatic("Could not update the order. Try again.", "تعذّر تحديث الطلب. حاول مجدداً.")));
  } finally { lock.current = false; setBusy(false); }
 }
 const label=(status:string)=>({CREATED:localizeStatic("Pending", "قيد الانتظار"),ACCEPTED:localizeStatic("Awaiting start", "بانتظار البدء"),IN_SERVICE:localizeStatic("Ongoing", "جارٍ التنفيذ"),AWAITING_COMPLETION:localizeStatic("Awaiting confirmation", "بانتظار تأكيد المشتري"),COMPLETED:localizeStatic("Completed", "مكتمل"),CANCELLED:localizeStatic("Cancelled", "ملغي"),DISPUTED:localizeStatic("Disputing", "قيد النزاع")}[status]??status);
 const open=(order:BusinessOrder)=>{app.setSelectedOrder({id:order.id,epalId:order.companionId,serviceName:order.serviceName,status:'PENDING',price:order.totalPrice,timestamp:order.createdAt??0});app.navigateTo('ORDER_DETAIL');};
 const chat=(order:BusinessOrder)=>app.navigateTo('IM_DETAIL',{orderId:order.id});
 const reviewed=(order:BusinessOrder)=>reviews.find(review=>review.orderId===order.id);
 const selectedReview = selected && reviewed(selected);
 const reviewAuthor = selectedReview?.userId === authUser?.id ? authUser : selected?.peer;
 // Which side of the order the reader is on.
 const isBuyer = (order: BusinessOrder) => order.viewerRole === 'buyer';
 const buyerView = !!selected && isBuyer(selected);
 const displayUnit = localizeServiceUnit(selected?.serviceUnit, displayLocale);
 const closedLabels = {
   REJECTED: localizeStatic("Declined", "مرفوض"), ACCEPT_TIMEOUT: undefined,
   START_TIMEOUT: undefined, COMPANION_STOPPED: localizeStatic("Stopped", "متوقف"),
   CANCELLED: undefined, ADMIN_CANCELLED: undefined,
 };
 const amount = (value: number, unitLabel?: string) => <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
   <span className="inline-flex" role="img" aria-label={localizeStatic("Coins", "عملة")}><CoinIcon /></span><bdi>{value}</bdi>{unitLabel && <bdi>/ {unitLabel}</bdi>}
 </span>;
 const statusText = (order: BusinessOrder) => {
  const orderStatus = displayStatus(order);
  return orderStatus === 'CANCELLED' && order.cancellationReason
   ? closedLabels[order.cancellationReason] || label('CANCELLED') : label(orderStatus);
 };
 const statusTone = (order: BusinessOrder) => ({ COMPLETED: 'text-ink-2', DISPUTED: 'text-amber-300', CANCELLED: 'text-rose-300' } as Record<string, string>)[displayStatus(order)] ?? 'text-brand-ink';
 const mine = (order: BusinessOrder) => order.viewerRole === 'companion';
 const primary = `${orderActionButton} bg-brand text-white`;
 const secondary = `${orderActionButton} bg-surface-2`;
 const declining = orders.find(order => order.id === declineId && order.status === 'CREATED');
 const declineDialog = <ConfirmDialog ar={ar} busy={busy} danger open={!!declining} title={localizeStatic("Decline order", "رفض الطلب")}
  onDismiss={() => setDeclineId(undefined)}
  onConfirm={() => { setDeclineId(undefined); if (declining) void changeOrder(declining, 'reject'); }} />;

 // Rating opens over the order as a sheet once the buyer has confirmed completion,
 // and again from the completed order for a buyer who skipped it.
 const rate = (order: BusinessOrder) => { setRating(5); setContent(''); setReviewError(''); setReviewTextBlocked(false); setReviewOrder(order); };
 const dismissReview = () => { if (!busy) setReviewOrder(null); };
 const reviewSheet = <BottomSheet open={!!reviewOrder} onClose={dismissReview} initialFocus="sheet" dir={ar ? 'rtl' : 'ltr'}
  title={localizeStatic("Rate this service", "تقييم الخدمة")}>
  {reviewOrder && <form className="flex flex-col px-4" onSubmit={async event => {
    event.preventDefault();
    if (!authToken || lock.current || !content.trim()) return;
    lock.current = true;
    setBusy(true);
    setReviewError('');
    setReviewTextBlocked(false);
    try {
     const review = await businessApi.createReview(authToken, reviewOrder.id, rating, content.trim());
     setReviews(rows => [...rows, review]);
     setReviewOrder(null);
    } catch (failure) {
     // Already reviewed elsewhere: read the order again so the page shows that review.
     if ((failure as Error).message === 'REVIEW_ALREADY_EXISTS') { setReviewOrder(null); setRevision(value => value + 1); }
     // Refused for its wording: said under the box; the stars and the text stay for another try.
     else if (wordlistBlock(failure)) setReviewTextBlocked(true);
     else setReviewError(restrictionMessage(displayLocale, failure) ?? localizeStatic("Could not submit your review. Try again.", "تعذر إرسال التقييم. حاول مجدداً."));
    } finally { lock.current = false; setBusy(false); }
   }}>
    <div className="flex items-center gap-3">
     <ResilientImage kind="avatar" src={selected?.peer?.avatarUrl} className="size-11 shrink-0 rounded-full object-cover" />
     <div className="min-w-0">
      {selected?.peer?.username && <p className="laeeb-nickname break-words font-semibold"><bdi>{selected.peer.username}</bdi></p>}
      <p className="text-[13.5px] text-ink-2"><bdi>{reviewOrder.serviceName}</bdi></p>
     </div>
    </div>
    <fieldset className="py-2.5">
     <legend className="sr-only">{localizeStatic("Star rating", "التقييم بالنجوم")}</legend>
     <div className="flex justify-center">
      {[1, 2, 3, 4, 5].map(value => <label key={value} className="relative grid size-11 cursor-pointer place-items-center rounded-lg focus-within:outline-2 focus-within:outline-brand-ink">
       <input type="radio" name="rating" value={value} aria-label={localizeStatic("{0} out of 5", "{0} من 5", {0: value})} checked={value === rating} onChange={() => setRating(value)} disabled={busy} className="sr-only" />
       <Star className={`size-9 stroke-0 transition-colors ${value <= rating ? 'fill-gold' : 'fill-surface-3'}`} aria-hidden="true" />
      </label>)}
     </div>
    </fieldset>
    <label htmlFor="order-review-feedback" className="block pb-1.5 text-[13px] font-semibold text-ink-2">{localizeStatic("Your feedback", "تعليقك")}</label>
    <textarea id="order-review-feedback" aria-describedby={reviewTextBlocked ? 'order-review-text-error order-review-count' : 'order-review-count'} aria-invalid={reviewTextBlocked || undefined}
     required maxLength={reviewFeedbackLimit} value={content} onChange={event => { setContent(event.target.value); setReviewTextBlocked(false); }}
     disabled={busy} className="block h-[110px] w-full resize-none rounded-xl border-[1.5px] border-transparent bg-surface-1 px-3.5 py-3 outline-none focus:border-brand" />
    {reviewTextBlocked && <p id="order-review-text-error" role="alert" className="pt-1.5 text-sm text-red-300">{wordlistMessage(displayLocale, 'review')}</p>}
    <p id="order-review-count" dir="ltr" className="pt-1 text-end text-xs tabular-nums text-ink-3">{content.length} / {reviewFeedbackLimit}</p>
    {reviewError && <p role="alert" className="pt-1 text-sm text-red-300">{reviewError}</p>}
    <SheetAction type="submit" className="mt-3" disabled={busy || !content.trim()}>{localizeStatic("Submit Review", "إرسال التقييم")}</SheetAction>
    <button type="button" disabled={busy} onClick={dismissReview} className="mt-1 min-h-11 text-center text-sm font-semibold text-ink-2">{localizeStatic("Skip", "تخطّي")}</button>
   </form>}
 </BottomSheet>;

 const notices = <>
  {loading&&<p role="status" className="py-3 text-sm text-ink-2">{localizeStatic("Loading orders…", "جارٍ تحميل الطلبات…")}</p>}
  {error&&<p role="alert" className="py-3 text-sm text-red-300">{error === loadFailed ? localizeStatic("Could not load orders. Try again.", "تعذّر تحميل الطلبات. حاول مجدداً.")
   : error === orderUnavailable ? localizeStatic("This order is not available.", "هذا الطلب غير متاح.") : error} <button onClick={()=>setRevision(value=>value+1)} className="min-h-11 underline">{localizeStatic("Retry", "إعادة المحاولة")}</button></p>}
 </>;

 if (detail) {
  const orderStatus = selected ? displayStatus(selected) : undefined;
  const stepIndex = orderStatus === 'DISPUTED' ? 3 : progressSteps.indexOf(orderStatus as typeof progressSteps[number]);
  const stepLabels = [
   localizeStatic("Order placed", "تم تقديم الطلب"), localizeStatic("Accepted", "تم القبول"),
   localizeStatic("Service started", "بدأت الخدمة"), label('AWAITING_COMPLETION'), label('COMPLETED'),
  ];
  const peerId = selected ? selected.peer?.id ?? (buyerView ? selected.companionId : selected.userId) : '';
  const serviceLine = selected?.gameName && selected.gameName !== selected.serviceName
   ? `${selected.gameName} · ${selected.serviceName}` : selected?.serviceName;
  const rows: [string, ReactNode][] = selected ? [
   [localizeStatic("Order ID", "رقم الطلب"), selected.id],
   [localizeStatic("Service", "الخدمة"), serviceLine],
   [localizeStatic("Quantity", "الكمية"), serviceQuantity(selected.quantity, selected.serviceUnit, displayLocale)],
   [localizeStatic("Unit Price", "سعر الوحدة"), amount(selected.unitPrice, displayUnit)],
   [selected.fundingStatus === 'RELEASED' ? (localizeStatic("Refunded", "المبلغ المُعاد")) : (localizeStatic("Total", "الإجمالي")), <span key="total" className="font-bold text-ink">{amount(selected.totalPrice)}</span>],
   [localizeStatic("Order time", "وقت الطلب"), <bdi key="created" dir="ltr">{formatOrderTime(selected.createdAt)}</bdi>],
   [localizeStatic("Service start", "بدء الخدمة"), <bdi key="started" dir="ltr">{formatOrderTime(selected.serviceStartedAt ?? selected.startedAt)}</bdi>],
   [localizeStatic("Service end", "انتهاء الخدمة"), <bdi key="ended" dir="ltr">{formatOrderTime(selected.serviceEndedAt)}</bdi>],
  ] : [];
  // The time is kept whole and left to right inside a right-to-left sentence.
  const confirmAt = selected ? autoConfirmDeadline(selected) : undefined;
  const confirmBy = confirmAt === undefined ? undefined : '\u2066' + formatOrderTime(confirmAt) + '\u2069';
  const waiting = selected?.status === 'ACCEPTED' && (buyerView ? selected.buyerStartConfirmedAt : selected.companionStartConfirmedAt);
  return <section key="order_detail" className="min-h-screen bg-canvas">
   <PageHeader sticky title={localizeStatic("Order Details", "تفاصيل الطلب")} onBack={app.handleBack} />
   <div className="px-4">
    {notices}
    {selected && <>
     <div className="flex items-center gap-3 py-2">
      <ResilientImage kind="avatar" src={selected.peer?.avatarUrl} className="size-12 shrink-0 rounded-full object-cover" />
      <div className="min-w-0 flex-1">
       {selected.peer?.username && <p className="laeeb-nickname truncate text-base font-bold"><bdi>{selected.peer.username}</bdi></p>}
       <p className="flex items-center text-[13px] text-ink-2">
        <span className="min-w-0 break-all"><IdLabel value={peerId} /></span>
        <button type="button" aria-label={localizeStatic("Copy ID", "نسخ المعرّف")} onClick={() => app.copyToClipboard(peerId)}
         className="-my-3 grid size-11 shrink-0 place-items-center rounded-full hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-ink">
         {app.copied ? <Check className="size-4 text-brand-ink" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
        </button>
       </p>
      </div>
      <button type="button" aria-label={localizeStatic("Chat", "محادثة")} onClick={()=>chat(selected)} className="grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-ink"><MessageSquare className="size-5" aria-hidden="true" /></button>
     </div>

     {orderStatus === 'CANCELLED'
      ? <p className="py-3 font-semibold text-rose-300">{statusText(selected)}</p>
      : <>
       <h2 className="pb-2 pt-5 text-[15px] font-bold">{localizeStatic("Progress", "التقدّم")}</h2>
       <ol aria-label={localizeStatic("Order status", "حالة الطلب")} className="pb-1">
        {stepLabels.map((text, index) => <li key={text} aria-current={index === stepIndex ? 'step' : undefined}
         className={`relative flex gap-3 pb-[18px] text-[14.5px] last:pb-0 ${index > stepIndex ? 'text-ink-3' : index === stepIndex ? 'font-bold text-ink' : 'text-ink'}`}>
         <span aria-hidden="true" className={`relative z-[1] mt-1 size-3 shrink-0 rounded-full ${index <= stepIndex ? 'bg-brand' : 'bg-surface-3'}`} />
         {index < stepLabels.length - 1 && <span aria-hidden="true" className={`absolute -bottom-1 start-[5px] top-3.5 w-0.5 ${index < stepIndex ? 'bg-brand' : 'bg-surface-3'}`} />}
         <span>{text}</span>
        </li>)}
       </ol>
       {confirmBy !== undefined && <p data-auto-confirm className="pt-2 text-sm text-ink-2">{buyerView
        ? localizeStatic("Confirm by {0}. After that the order is confirmed automatically and the companion is paid.", "يُرجى التأكيد قبل {0}، وبعدها يُؤكَّد الطلب تلقائيًا ويُدفع للرفيق.", {0: confirmBy})
        : localizeStatic("The buyer has until {0} to confirm. After that the order is settled automatically.", "أمام المشتري حتى {0} للتأكيد، وبعدها تتم التسوية تلقائيًا.", {0: confirmBy})}</p>}
       {orderStatus === 'DISPUTED' && <p className="pt-2 text-sm text-amber-300">
        {label('DISPUTED')} · {localizeStatic("Coins stay on hold while support reviews the order.", "تبقى العملات مجمّدة بينما يراجع فريق الدعم الطلب.")}
       </p>}
      </>}

     <h2 className={sectionLabel}>{localizeStatic("Details", "التفاصيل")}</h2>
     <dl className="divide-y divide-line">{rows.map(([key, value]) => <div key={key} className="flex min-h-[54px] items-center justify-between gap-3 py-2.5">
      <dt className="shrink-0 font-semibold text-ink">{key}</dt>
      <dd className="min-w-0 text-end text-ink-2 [overflow-wrap:anywhere]">{typeof value === 'string' ? <bdi>{value}</bdi> : value}</dd>
     </div>)}</dl>

     {selectedReview && (buyerView || selectedReview.status === 'APPROVED') && <><h2 className={sectionLabel}>{localizeStatic("Review", "التقييم")}</h2><div className="flex gap-3 pt-1">
      <ResilientImage kind="avatar" src={reviewAuthor?.avatarUrl} className="size-10 shrink-0 rounded-full object-cover" />
      <div className="min-w-0 flex-1">
       <div className="flex items-baseline justify-between gap-3">
        <p className="laeeb-nickname truncate text-sm font-bold"><bdi>{reviewAuthor?.username || (localizeStatic("Buyer", "المشتري"))}</bdi></p>
        {selectedReview.createdAt > 0 && <time className="shrink-0 text-xs text-ink-2"><bdi dir="ltr">{formatOrderTime(selectedReview.createdAt)}</bdi></time>}
       </div>
       <div className="flex gap-0.5 pt-1" role="img" aria-label={localizeStatic("{0} out of 5", "{0} من 5", {0: selectedReview.rating})}>
        {[0,1,2,3,4].map(index => <Star key={index} aria-hidden="true" className={`size-3.5 ${index < selectedReview.rating ? 'fill-current text-gold' : 'text-ink-3'}`} />)}
       </div>
       {selectedReview.content && <p dir="auto" className="whitespace-pre-wrap break-words pt-1.5 text-sm text-ink">{selectedReview.content}</p>}
      </div>
     </div></>}

     {authToken && <OrderCompletionActions key={selected.id} order={selected} buyer={buyerView}
      companion={mine(selected)} token={authToken} ar={ar} onChange={updated => {
       orderRevision.current += 1;
       applyUpdate(updated);
       void fetchWallet(); void fetchTransactions();
       if (buyerView && updated.status === 'COMPLETED' && !selectedReview) rate(updated);
      }} />}

     {buyerView && selected.status === 'COMPLETED' && reviewsLoaded && !selectedReview && <div className={orderActionBar}>
      <button type="button" aria-haspopup="dialog" disabled={busy} onClick={() => rate(selected)} className={primary}>{localizeStatic("Rate this service", "تقييم الخدمة")}</button>
     </div>}

     {selected.status === 'CREATED' && mine(selected) && <div className={orderActionBar}><div className={orderActionButtons}>
      <button disabled={busy} type="button" className={primary} onClick={() => void changeOrder(selected, 'accept')}>{localizeStatic("Accept", "قبول")}</button>
      <button disabled={busy} type="button" aria-haspopup="dialog" className={secondary} onClick={() => setDeclineId(selected.id)}>{localizeStatic("Decline", "رفض")}</button>
     </div></div>}
     {selected.status === 'ACCEPTED' && <div className={orderActionBar}>
      {waiting && <p role="status" className="pb-2 text-center text-sm text-ink-2">{localizeStatic("Waiting for the other participant to confirm.", "بانتظار تأكيد الطرف الآخر.")}</p>}
      <div className={orderActionButtons}>
       {!waiting && <button disabled={busy} type="button" className={primary} onClick={() => void changeOrder(selected, 'start')}>{localizeStatic("Confirm start", "تأكيد البدء")}</button>}
       <button disabled={busy} type="button" aria-haspopup="dialog" className={secondary} onClick={() => setCancelId(selected.id)}>{localizeStatic("Cancel Order", "إلغاء الطلب")}</button>
      </div>
     </div>}
     {selected.status === 'CREATED' && buyerView && <div className={orderActionBar}>
      <button type="button" aria-haspopup="dialog" disabled={busy} onClick={() => setCancelId(selected.id)} className={secondary}>{localizeStatic("Cancel Order", "إلغاء الطلب")}</button>
     </div>}
     <CancelOrderDialog ar={ar} busy={busy} open={cancelId === selected.id && (selected.status === 'CREATED' || selected.status === 'ACCEPTED')}
      onDismiss={() => setCancelId(undefined)}
      onConfirm={() => { setCancelId(undefined); void changeOrder(selected); }} />
     {declineDialog}
    </>}
    {reviewSheet}
   </div>
  </section>;
 }

 return <section key={player?'player_orders':'purchase_history'} className={embedded ? '' : 'min-h-screen bg-canvas'}>
  {!embedded && <PageHeader sticky title={localizeStatic("Purchase History", "سجل المشتريات")} onBack={app.handleBack} end={<>
   <button type="button" aria-label={localizeStatic("Search orders", "بحث الطلبات")} aria-expanded={expanded}
    onClick={() => { setExpanded(value => !value); setSearch(''); }}
    className="grid size-11 place-items-center rounded-full text-ink hover:bg-surface-2"><Search className="size-5" aria-hidden="true" /></button>
   <button type="button" aria-label={localizeStatic("Filter dates", "تصفية التاريخ")} aria-haspopup="dialog" onClick={() => setShowDates(true)}
    className={`grid size-11 place-items-center rounded-full hover:bg-surface-2 ${dates.start || dates.end ? 'text-brand-ink' : 'text-ink'}`}><Calendar className="size-5" aria-hidden="true" /></button>
  </>} />}
  <div className={embedded ? 'pt-2' : 'px-4 pb-6'}>
   {expanded && !embedded && <input autoFocus aria-label={localizeStatic("Search orders", "بحث الطلبات")} value={search} onChange={event=>setSearch(event.target.value)}
    placeholder={localizeStatic("Search orders…", "بحث الطلبات…")} className="mb-3 block h-11 w-full min-w-0 rounded-xl bg-surface-1 px-3.5 text-[15px] outline-none placeholder:text-ink-3 focus:ring-2 focus:ring-brand" />}
   {isCompanion && <div role="group" aria-label={localizeStatic("Order ownership", "جهة الطلب")} className="mb-2 flex rounded-xl bg-surface-1 p-[3px]">
    {orderOwners.map(value => <button key={value} type="button" aria-pressed={ownerView === value} onClick={() => updateSelection({ owner: value })}
     className={`min-h-11 min-w-0 flex-1 rounded-[9px] px-2 text-center text-sm font-semibold leading-tight focus-visible:outline-2 focus-visible:outline-brand-ink ${ownerView === value ? 'bg-surface-3 text-ink' : 'text-ink-2'}`}>
     {value === 'buyer' ? (localizeStatic("My orders", "طلباتي")) : (localizeStatic("Customer orders", "طلبات العملاء"))}
    </button>)}
   </div>}
   <div role="group" aria-label={localizeStatic("Order status", "حالة الطلب")} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
    {orderTabs.map(value => <button key={value} type="button" aria-pressed={orderFilter === value}
     onClick={() => updateSelection({ status: value })} className="group flex min-h-11 shrink-0 items-center focus-visible:outline-none">
     <span className={`flex h-[34px] items-center whitespace-nowrap rounded-full px-3.5 text-sm font-semibold group-focus-visible:outline-2 group-focus-visible:outline-brand-ink ${orderFilter === value ? 'bg-white text-canvas' : 'bg-surface-1 text-ink-2'}`}>
      {value === 'ALL' ? (localizeStatic("All", "الكل")) : label(value)}
     </span>
    </button>)}
   </div>
   {notices}
   <div>{orders.map(order => {
    const pending = order.status === 'CREATED' && mine(order);
    return <article key={order.id} className="border-b border-line">
     <button type="button" onClick={() => open(order)}
      className="flex min-h-16 w-full items-center gap-2 py-2.5 text-start focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-brand-ink">
      <span className="min-w-0 flex-1">
       <span className="flex min-w-0 items-baseline gap-1.5">
        <bdi className="min-w-0 truncate text-[15px] font-semibold">{order.serviceName}</bdi>
        {/* What was ordered: so many hours, or so many matches. */}
        <bdi className="shrink-0 text-[13px] text-ink-2">{serviceQuantity(order.quantity, order.serviceUnit, displayLocale)}</bdi>
       </span>
       <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[13px] text-ink-2">
        {ownerView === 'customer' && order.peer?.username && <><bdi className="laeeb-nickname min-w-0 truncate">{order.peer.username}</bdi><span aria-hidden="true">·</span></>}
        <bdi dir="ltr" className="shrink-0">{formatOrderTime(order.createdAt)}</bdi>
       </span>
      </span>
      <span className={`max-w-[58%] shrink-0 truncate text-end text-[13px] font-semibold ${statusTone(order)}`}>{statusText(order)}</span>
      <ChevronRight className="size-4 shrink-0 text-ink-3 rtl:rotate-180" aria-hidden="true" />
     </button>
     {pending && <div className="grid grid-cols-2 gap-2 pb-3">
      <button type="button" disabled={busy} onClick={() => void changeOrder(order, 'accept')} className="min-h-11 rounded-[14px] bg-brand px-2 font-bold text-white disabled:opacity-50">{localizeStatic("Accept", "قبول")}</button>
      <button type="button" disabled={busy} aria-haspopup="dialog" onClick={() => setDeclineId(order.id)} className="min-h-11 rounded-[14px] bg-surface-2 px-2 font-bold disabled:opacity-50">{localizeStatic("Decline", "رفض")}</button>
     </div>}
    </article>;
   })}</div>
   {!loading&&!error&&!orders.length&&<p className="py-14 text-center font-bold text-ink">{localizeStatic("No orders found", "لا توجد طلبات")}</p>}
   {nextCursor && !loading && !error && <div ref={sentinel} data-orders-more className="py-4 text-center text-sm text-ink-2">
    {moreFailed
     ? <p role="alert">{localizeStatic("Could not load more orders.", "تعذّر تحميل المزيد من الطلبات.")} <button type="button" onClick={() => loadMoreRef.current()} className="min-h-11 font-semibold text-ink underline">{localizeStatic("Retry", "إعادة المحاولة")}</button></p>
     : <p role="status">{localizeStatic("Loading more orders…", "جارٍ تحميل المزيد من الطلبات…")}</p>}
   </div>}
  </div>
  {declineDialog}
  {reviewSheet}
  {!embedded && <DateRangeSheet open={showDates} ar={ar} range={dates} onChange={setDates} onClose={() => setShowDates(false)} />}
 </section>;
}
