import { GiftButton } from '../components/GiftButton';
import { giftText } from '../components/giftCopy';
import { useSourceCopy } from '../i18n/sourceCopy';
import { relationshipCopy } from '../lib/relationshipCopy';
import React, { useEffect, useRef, useState } from 'react';
import type { ConversationOrderEvent, ConversationSummary, DirectMessage } from '@shared/directMessages';
import { useApp } from '../app/AppContext';
import { ResilientImage } from '../components/ResilientImage';
import { formatChatMessageTime } from '../lib/chatTime';
import { businessApi, type BusinessOrder } from '../services/businessApi';
import { ArrowLeft, Ban, Flag, Send, MoreHorizontal } from 'lucide-react';
import { greetingText } from '@shared/greetings';
import { greetingCopy } from '../lib/greetingCopy';
import { BottomSheet } from '../components/ui/BottomSheet';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ChatOrderPanel, type ChatOrderAction } from './ChatOrderPanel';
import { accountDeletionCopy } from '../components/accountDeletionCopy';

function mergeMessages(existing: DirectMessage[], incoming: DirectMessage[]) {
  return [...new Map([...existing, ...incoming].map(row => [row.sequence, row])).values()]
    .sort((a, b) => a.sequence - b.sequence);
}

const orderEventLabels: Record<ConversationOrderEvent['kind'], [string, string]> = {
  PLACED: ['Order placed', 'تم تقديم الطلب'],
  ACCEPTED: ['Order accepted', 'تم قبول الطلب'],
  STARTED: ['Service started', 'بدأت الخدمة'],
  PROOF_SUBMITTED: ['Completion proof submitted', 'تم إرسال إثبات إتمام الخدمة'],
  DISPUTED: ['Order disputed', 'تم فتح نزاع على الطلب'],
  COMPLETED: ['Order completed', 'اكتمل الطلب'],
  CANCELLED: ['Order cancelled', 'تم إلغاء الطلب'],
  DECLINED: ['Order declined', 'تم رفض الطلب'],
  STOPPED: ['Service stopped', 'تم إيقاف الخدمة'],
};

/** Refusals that stay the same however often the chat is reopened. */
const CHAT_REFUSED = new Set(['CHAT_PEER_NOT_FOUND', 'COMPANION_NOT_FOUND', 'CHAT_ACTION_BLOCKED', 'CHAT_REGION_UNAVAILABLE',
  'CHAT_SELF_NOT_ALLOWED', 'CHAT_COMPANION_NOT_APPROVED', 'CHAT_TARGET_REQUIRED']);

export function ImDetailView() {
  const localizeStatic = useSourceCopy();
  const { authToken, authUser, chatTarget, handleBack, locale, navigateTo, setSelectedOrder, fetchWallet, fetchTransactions, changeRelationship, blockedUsers, relationProfile, notify } = useApp();
  const greetingLabels = greetingCopy(locale);
  const [confirmReport, setConfirmReport] = useState(false);
  const ar = locale === 'ar';
  const relationshipLabels = relationshipCopy(locale);
  const [conversation, setConversation] = useState<ConversationSummary | null>(null);
  const [showPeerMenu, setShowPeerMenu] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const peerId = conversation?.peer.id ?? '';
  const blocked = conversation?.readOnly || blockedUsers.has(relationProfile(peerId));
  const blockedByMe = blockedUsers.has(relationProfile(peerId));
  const [orderEvents, setOrderEvents] = useState<ConversationOrderEvent[]>([]);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [refused, setRefused] = useState<false | 'follow' | 'closed'>(false);
  const [sendError, setSendError] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [orders, setOrders] = useState<BusinessOrder[]>([]);
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [serverOffset, setServerOffset] = useState(0);
  const orderRequest = useRef(0);
  const orderLock = useRef(false);
  const sendLock = useRef(false);
  const retry = useRef<{ content: string; id: string } | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  useEffect(() => {
    if (!authToken || !chatTarget) return;
    const token = authToken;
    const target = chatTarget;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let id = 'conversationId' in target ? target.conversationId : '';
    let after: number | undefined;
    setConversation(null);
    setOrders([]);
    setOrderError('');
    orderRequest.current += 1;
    setMessages([]);
    setOrderEvents([]);
    setDraft('');
    retry.current = null;
    setSendError(false);
    setHasOlder(false);
    setLoadError(false);
    setRefused(false);
    let refusedNow = false;
    const stopped = () => refusedNow;
    const poll = async () => {
      try {
        if (!id) {
          if ('conversationId' in target) return;
          id = (await businessApi.openConversation(token, target)).id;
        }
        if (!active) return;
        const orderVersion = orderRequest.current;
        const page = await businessApi.conversationMessages(token, id, after === undefined ? undefined : { after });
        if (!active) return;
        setConversation(page.conversation);
        if (!orderLock.current && orderVersion === orderRequest.current) {
          setOrders(page.orders);
          setOrderEvents(page.orderEvents ?? []);
          setServerOffset(page.serverTime - Date.now());
        }
        if (after === undefined) setHasOlder(page.hasOlder);
        setMessages(prev => mergeMessages(prev, page.messages).map(message =>
          page.conversation.deletedSenderIds?.includes(message.senderId)
            ? { ...message, content: '', deletedAt: message.deletedAt ?? Date.now() } : message));
        after = page.messages.at(-1)?.sequence ?? after ?? 0;
        if (after && document.visibilityState === 'visible') await businessApi.markConversationRead(token, id, after);
        if (active) setLoadError(false);
      } catch (error) {
        if (active) setLoadError(true);
        // The server refused to open this chat. Asking again every few seconds cannot change that.
        if (!id && error instanceof Error && CHAT_REFUSED.has(error.message)) {
          refusedNow = true;
          if (active) setRefused(error.message === 'CHAT_PEER_NOT_FOUND' && 'userId' in target ? 'follow' : 'closed');
        }
      } finally {
        if (active && !stopped()) timer = setTimeout(poll, 4000);
      }
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [authToken, chatTarget, revision]);

  useEffect(() => {
    if (viewport.current && stickToBottom.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [messages.length, orderEvents.length]);

  async function updateChatOrder(order: BusinessOrder, action: ChatOrderAction) {
    if (!authToken || orderLock.current) return;
    orderLock.current = true;
    const version = ++orderRequest.current;
    setOrderBusy(true);
    setOrderError('');
    try {
      const updated = await businessApi.updateOrder(authToken, order.id, action);
      if (version !== orderRequest.current) return;
      setOrders(previous => previous.map(row => row.id === updated.id ? updated : row));
      void fetchWallet();
      void fetchTransactions();
    } catch {
      if (version === orderRequest.current) setOrderError(localizeStatic("Could not update the order. Check its status and try again.", "تعذر تحديث الطلب. تحقق من حالته وحاول مجدداً."));
    } finally {
      orderLock.current = false;
      setOrderBusy(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (blocked || !authToken || !conversation || !content || sendLock.current) return;
    sendLock.current = true;
    setBusy(true);
    setSendError(false);
    if (retry.current?.content !== content) retry.current = { content, id: crypto.randomUUID() };
    try {
      const message = await businessApi.sendConversationMessage(authToken, conversation.id, content, retry.current.id);
      stickToBottom.current = true;
      setMessages(prev => mergeMessages(prev, [message]));
      setDraft('');
      retry.current = null;
    } catch {
      setSendError(true);
    } finally {
      sendLock.current = false;
      setBusy(false);
    }
  }

  const firstMessageAt = messages[0]?.createdAt ?? 0;
  const timeline = [...messages, ...orderEvents.filter(event => !hasOlder || event.createdAt >= firstMessageAt)]
    .sort((left, right) => left.createdAt - right.createdAt);
  const chatNow = new Date();

  return <section data-app-fixed-page className="fixed inset-0 z-[110] bg-canvas flex flex-col">
    <header className="sticky top-0 z-30 flex h-[52px] shrink-0 items-center gap-1.5 bg-canvas/80 px-1 backdrop-blur-md">
      <button aria-label={localizeStatic("Back", "رجوع")} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-surface-1" onClick={handleBack}><ArrowLeft className="w-6 h-6 rtl:rotate-180"/></button>
      {conversation && <>
        <ResilientImage kind="avatar" src={conversation.peer.avatarUrl} className="size-10 rounded-full object-cover" />
        <h1 className="laeeb-nickname min-w-0 truncate font-bold flex-1"><bdi>{conversation.peer.deleted || conversation.deletedSenderIds?.includes(conversation.peer.id) ? accountDeletionCopy(locale).deletedAccount : conversation.peer.displayName}</bdi></h1>
        <button type="button" aria-label={relationshipLabels.chatOptions} aria-haspopup="dialog" onClick={() => setShowPeerMenu(true)} className="grid size-11 place-items-center rounded-full hover:bg-surface-1"><MoreHorizontal /></button>
        <BottomSheet open={showPeerMenu} onClose={() => setShowPeerMenu(false)} label={relationshipLabels.chatOptions} initialFocus="sheet">
          <button type="button" className={`flex min-h-[54px] w-full items-center gap-3 px-4 text-start font-semibold ${blockedByMe ? '' : 'text-bad'}`}
            onClick={() => { setShowPeerMenu(false); setConfirmBlock(true); }}>
            <Ban className="size-5 shrink-0" aria-hidden="true" />{blockedByMe ? relationshipLabels.unblock : relationshipLabels.block}
          </button>
          {/* A greeting from someone the reader never followed can be reported from here. */}
          {conversation.greetedByPeer && <button type="button" className="flex min-h-[54px] w-full items-center gap-3 px-4 text-start font-semibold"
            onClick={() => { setShowPeerMenu(false); setConfirmReport(true); }}>
            <Flag className="size-5 shrink-0" aria-hidden="true" />{greetingLabels.report}
          </button>}
        </BottomSheet>
        <ConfirmDialog open={confirmReport} title={greetingLabels.confirmReport} description={greetingLabels.reportEffects} ar={ar}
          confirmLabel={greetingLabels.report} onDismiss={() => setConfirmReport(false)}
          onConfirm={() => {
            setConfirmReport(false);
            if (!authToken) return;
            void businessApi.submitReport(authToken, 'USER', peerId, 'GREETING: unwanted greeting')
              .then(() => notify(greetingLabels.reported), () => notify(greetingLabels.reportFailed));
          }} />
        <ConfirmDialog open={confirmBlock} danger={!blockedByMe}
          title={blockedByMe ? relationshipLabels.confirmUnblock : relationshipLabels.confirmBlock}
          description={blockedByMe ? relationshipLabels.unblockEffects : relationshipLabels.blockEffects}
          cancelLabel={relationshipLabels.back} confirmLabel={relationshipLabels.confirm}
          onDismiss={() => setConfirmBlock(false)}
          onConfirm={() => { setConfirmBlock(false); void changeRelationship(peerId, blockedByMe ? 'unblock' : 'block'); }} />
      </>}
    </header>
    {refused && <p role="alert" data-chat-refused className="px-4 py-3 text-sm text-ink-2">{refused === 'follow'
      ? localizeStatic("You can chat with this user once you follow each other.", "يمكنك مراسلة هذا المستخدم بعد أن يتابع كلٌّ منكما الآخر.")
      : localizeStatic("Chat is not available with this user.", "المحادثة غير متاحة مع هذا المستخدم.")}</p>}
    {loadError && !refused && <p role="alert" className="px-4 py-3 text-sm text-ink-2">{localizeStatic("Could not open or refresh the conversation.", "تعذر فتح المحادثة أو تحديثها.")} <button className="underline" onClick={() => setRevision(n => n + 1)}>{localizeStatic("Retry", "إعادة المحاولة")}</button></p>}
    {!conversation && !loadError && !refused && <p role="status" className="px-4 py-3 text-sm text-ink-2">{localizeStatic("Loading conversation…", "جارٍ التحميل…")}</p>}
    {conversation && <>
      {authUser && <ChatOrderPanel orders={orders} serverOffset={serverOffset}
        ar={ar} busy={orderBusy} error={orderError}
        onAction={updateChatOrder} onDetails={order => {
          setSelectedOrder({ id: order.id, epalId: order.companionId, serviceName: order.serviceName, status: 'PENDING', price: order.totalPrice, timestamp: order.createdAt ?? 0 });
          navigateTo('ORDER_DETAIL');
        }} />}
      <div className="flex-1 overflow-auto p-6 space-y-4" ref={viewport} onScroll={event => {
        const el = event.currentTarget;
        stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
      }}>
        {hasOlder && <button disabled={olderBusy} className="min-h-11 min-w-11 underline" onClick={async () => {
          if (!authToken || olderBusy || !messages[0]) return;
          setOlderBusy(true);
          setHistoryError(false);
          try {
            const older = await businessApi.conversationMessages(authToken, conversation.id, { before: messages[0].sequence });
            stickToBottom.current = false;
            setMessages(prev => mergeMessages(prev, older.messages));
            setHasOlder(older.hasOlder);
          } catch { setHistoryError(true); }
          finally { setOlderBusy(false); }
        }}>{localizeStatic("Load older messages", "تحميل الرسائل السابقة")}</button>}
        {historyError && <p role="alert">{localizeStatic("Could not load older messages.", "تعذر تحميل الرسائل السابقة.")}</p>}
        {!timeline.length && <p>{localizeStatic("Start the conversation with a message.", "ابدأ المحادثة برسالة.")}</p>}
        {timeline.map((entry, index) => {
          const marker = formatChatMessageTime(entry.createdAt, timeline[index - 1]?.createdAt, locale, chatNow);
          const isSystem = 'kind' in entry;
          const mine = !isSystem && entry.senderId === authUser?.id;
          return <React.Fragment key={isSystem ? entry.orderId + ':' + entry.kind : entry.sequence}>
            {marker && <div className="text-center text-xs text-ink-2">
              <time dateTime={new Date(entry.createdAt).toISOString()}><bdi>{marker}</bdi></time>
            </div>}
            {isSystem ? (
              <p className="mx-auto max-w-[85%] text-center text-xs leading-relaxed text-ink-2 [overflow-wrap:anywhere]">
                {localizeStatic(...orderEventLabels[entry.kind])} <span aria-hidden="true">·</span> <bdi>{entry.serviceName}</bdi>
              </p>
            ) : <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${mine ? 'bg-brand text-white rounded-tr-sm' : 'bg-surface-2 rounded-tl-sm'}`}>
                <p dir="auto" className="whitespace-pre-wrap break-words">{entry.deletedAt ? accountDeletionCopy(locale).deletedMessage : entry.gift ? giftText(entry.gift, locale) : entry.greeting ? greetingText(locale, entry.greeting.textId) : entry.content}</p>
              </div>
            </div>}
          </React.Fragment>;
        })}
      </div>
      {blocked ? <p role="status" className="border-t border-line bg-surface-1 p-4 text-center text-sm text-ink-2">{relationshipLabels.messagingUnavailable}</p>
        : conversation.awaitingGreetingReply ? <p role="status" className="border-t border-line bg-surface-1 p-4 text-center text-sm text-ink-2">{greetingLabels.awaitingReply}</p> : <form onSubmit={submit} className="p-4 raised border-t border-line flex items-center gap-3">
        {conversation.peer.giftCompanionId && <GiftButton companionId={conversation.peer.giftCompanionId}
          name={conversation.peer.displayName} onSent={() => setRevision(value => value + 1)}/>}
        <textarea rows={1} className="min-w-0 flex-1 rounded-2xl bg-surface-1 border border-line p-3 resize-none" placeholder={localizeStatic("Type a message…", "اكتب رسالة…")} aria-label={localizeStatic("Message", "رسالة")} maxLength={2000} value={draft} disabled={busy} onChange={event => setDraft(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void submit(event as unknown as React.FormEvent);}}} />
        <button aria-label={localizeStatic("Send", "إرسال")} className="size-11 shrink-0 rounded-full bg-brand text-white flex items-center justify-center disabled:opacity-50" disabled={busy || !draft.trim()}><Send className="w-5 h-5"/></button>
      </form>}
      {sendError && <p role="alert">{localizeStatic("Could not send. Your draft is kept; try again.", "تعذر الإرسال. يمكنك المحاولة مجدداً.")}</p>}
    </>}
  </section>;
}
