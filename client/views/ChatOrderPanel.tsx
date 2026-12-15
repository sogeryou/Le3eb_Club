import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Gamepad2, Pin } from 'lucide-react';
import type { BusinessOrder } from '../services/businessApi';
import { CoinIcon } from '../components/ui/CoinIcon';
import { CancelOrderDialog } from '../components/CancelOrderDialog';
import { ConfirmDialog } from '../components/ConfirmDialog';

export type ChatOrderAction = 'accept' | 'start' | 'reject' | 'cancel';

type Props = {
  orders: BusinessOrder[];
  userId: string;
  serverOffset: number;
  ar: boolean;
  busy: boolean;
  error: string;
  onAction: (order: BusinessOrder, action: ChatOrderAction) => void;
  onDetails: (order: BusinessOrder) => void;
};

function formatTime(seconds: number) {
  return [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
}

export function ChatOrderPanel({ orders, userId, serverOffset, ar, busy, error, onAction, onDetails }: Props) {
  const localizeStatic = useSourceCopy();
  const [clock, setClock] = useState(Date.now);
  const [cancelId, setCancelId] = useState<string>();
  const [declineId, setDeclineId] = useState<string>();
  const declineOrder = orders.find(order => order.id === declineId && order.status === 'CREATED');
  const cancelOrder = orders.find(order => order.id === cancelId && order.status === 'ACCEPTED');
  const cancelExpired = cancelOrder?.startBy !== undefined && cancelOrder.startBy <= clock + serverOffset;
  const ticking = orders.some(order => order.status === 'CREATED' || order.status === 'ACCEPTED' || order.status === 'IN_SERVICE');
  useEffect(() => {
    if (!ticking) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);

  const shown = orders.filter(order => order.status !== 'COMPLETED' && order.status !== 'CANCELLED' && order.status !== 'DISPUTED').reverse();
  if (!shown.length) return null;

  const status = {
    CREATED: localizeStatic("Waiting for acceptance", "بانتظار قبول الطلب"),
    ACCEPTED: localizeStatic("Confirm service start", "تأكيد بدء الخدمة"),
    IN_SERVICE: localizeStatic("Service in progress", "الخدمة جارية"),
    AWAITING_COMPLETION: localizeStatic("Waiting for buyer confirmation", "بانتظار تأكيد المشتري"),
  };
  const button = 'min-h-11 min-w-0 rounded-xl px-2 py-2 text-center text-sm font-bold leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c98af8] disabled:opacity-60';

  return <><details open className="group shrink-0 border-b border-[#39264b] bg-[#160c22]" aria-label={localizeStatic("Pinned orders", "الطلبات المثبّتة")}>
    <summary className="mx-auto flex max-w-xl cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#e9d7f7] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#c98af8] [&::-webkit-details-marker]:hidden">
      <Pin className="size-4 text-[#c98af8]" aria-hidden="true" />
      <span className="flex-1">{localizeStatic("Pinned order", "الطلب المثبّت")}{shown.length > 1 && <span className="ms-2">{shown.length}</span>}</span>
      <ChevronDown className="size-4 group-open:rotate-180" aria-hidden="true" />
    </summary>
    <div className="mx-auto max-h-[42dvh] max-w-xl space-y-3 overflow-y-auto px-4 pb-3">
      {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
      {shown.map(order => {
        const buyer = userId === order.userId;
        const awaiting = order.status === 'ACCEPTED';
        const mine = (buyer ? order.buyerStartConfirmedAt : order.companionStartConfirmedAt) !== undefined;
        const deadline = awaiting ? order.startBy : order.status === 'CREATED' ? order.acceptBy : undefined;
        const now = clock + serverOffset;
        const remaining = deadline === undefined ? undefined : Math.max(0, Math.ceil((deadline - now) / 1000));
        const time = remaining ?? (order.status === 'IN_SERVICE' && order.startedAt !== undefined ? Math.max(0, Math.floor((now - order.startedAt) / 1000)) : undefined);
        return <div key={order.id} className="space-y-2">
        <article className="space-y-2.5 rounded-xl border border-[#49305d] bg-[#21132e] p-3 text-[#fbf2ff]">
          <div className="flex items-center justify-between gap-2 text-sm">
            <h2 aria-live="polite" className="font-bold">{status[order.status]}</h2>
            {time !== undefined && <span role="timer" dir="ltr" className="shrink-0 tabular-nums text-[#e3baff]">{formatTime(time)}</span>}
          </div>
          <button type="button" aria-label={localizeStatic("Order details", "تفاصيل الطلب")} onClick={() => onDetails(order)}
            className="flex min-h-11 w-full items-center gap-2 border-t border-[#49305d] pt-2 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c98af8]">
            <Gamepad2 className="size-4 shrink-0 text-[#c98af8]" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-semibold"><bdi>{order.serviceName}</bdi></span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-[#e3baff]" aria-label={localizeStatic("{0} coins", "{0} عملة", {0: order.totalPrice})}>
              <bdi>{order.totalPrice}</bdi><span aria-hidden="true"><CoinIcon /></span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-[#d1bdde] rtl:rotate-180" aria-hidden="true" />
          </button>
        </article>
          {order.status === 'CREATED' && !buyer && <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy || remaining === 0} className={`${button} bg-[#c98af8] text-[#241030]`} onClick={() => onAction(order, 'accept')}>{localizeStatic("Accept Order", "قبول الطلب")}</button>
              <button type="button" disabled={busy || remaining === 0} aria-haspopup="dialog" className={`${button} border border-white/15 bg-white/5 text-[#fbf2ff]`} onClick={() => setDeclineId(order.id)}>{localizeStatic("Decline order", "رفض الطلب")}</button>
          </div>}
          {awaiting && <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2">
            <button type="button" disabled={busy || mine || remaining === 0} aria-live="polite"
              className={`${button} ${mine ? 'border border-[#49305d] bg-[#21132e] text-[#e9d7f7] disabled:opacity-100' : 'bg-[#c98af8] text-[#241030]'}`}
              onClick={() => onAction(order, 'start')}>
              {mine
                ? (buyer ? (localizeStatic("Waiting for Companion to confirm", "بانتظار تأكيد الرفيق")) : (localizeStatic("Waiting for Buyer to confirm", "بانتظار تأكيد المشتري")))
                : (localizeStatic("Confirm start", "أكّد البدء"))}
            </button>
            <button type="button" aria-haspopup="dialog" disabled={busy || remaining === 0}
              className={`${button} border border-white/15 bg-white/5 text-[#fbf2ff]`}
              onClick={() => setCancelId(order.id)}>
              {localizeStatic("Cancel Order", "إلغاء الطلب")}
            </button>
          </div>}
        </div>;
      })}
    </div>
  </details>
    <CancelOrderDialog ar={ar} busy={busy} open={!!cancelOrder && !cancelExpired}
      onDismiss={() => setCancelId(undefined)}
      onConfirm={() => {
        if (!cancelOrder || cancelExpired) return;
        setCancelId(undefined);
        onAction(cancelOrder, 'cancel');
      }} />
    <ConfirmDialog ar={ar} busy={busy} danger open={!!declineOrder} title={localizeStatic("Decline order", "رفض الطلب")}
      onDismiss={() => setDeclineId(undefined)}
      onConfirm={() => {
        setDeclineId(undefined);
        if (declineOrder) onAction(declineOrder, 'reject');
      }} />
  </>;
}
