import React, { useEffect, useRef, useState } from 'react';
import type { ConversationSummary, DirectMessage } from '@shared/directMessages';
import { useApp } from '../app/AppContext';
import { ResilientImage } from '../components/ResilientImage';
import { businessApi, type BusinessOrder } from '../services/businessApi';
import { ArrowLeft, Send } from 'lucide-react';
import { ChatOrderPanel, type ChatOrderAction } from './ChatOrderPanel';

function mergeMessages(existing: DirectMessage[], incoming: DirectMessage[]) {
  return [...new Map([...existing, ...incoming].map(row => [row.sequence, row])).values()]
    .sort((a, b) => a.sequence - b.sequence);
}

export function ImDetailView() {
  const { authToken, authUser, chatTarget, handleBack, locale, navigateTo, setSelectedOrder, fetchWallet, fetchTransactions } = useApp();
  const ar = locale === 'ar';
  const [conversation, setConversation] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [olderBusy, setOlderBusy] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadError, setLoadError] = useState(false);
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
    setDraft('');
    retry.current = null;
    setSendError(false);
    setHasOlder(false);
    setLoadError(false);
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
          setServerOffset(page.serverTime - Date.now());
        }
        if (after === undefined) setHasOlder(page.hasOlder);
        setMessages(prev => mergeMessages(prev, page.messages));
        after = page.messages.at(-1)?.sequence ?? after ?? 0;
        if (after && document.visibilityState === 'visible') await businessApi.markConversationRead(token, id, after);
        if (active) setLoadError(false);
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) timer = setTimeout(poll, 4000);
      }
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [authToken, chatTarget, revision]);

  useEffect(() => {
    if (viewport.current && stickToBottom.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [messages]);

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
      if (version === orderRequest.current) setOrderError(ar ? 'تعذر تحديث الطلب. تحقق من حالته وحاول مجدداً.' : 'Could not update the order. Check its status and try again.');
    } finally {
      orderLock.current = false;
      setOrderBusy(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!authToken || !conversation || !content || sendLock.current) return;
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

  return <section className="fixed inset-0 z-[110] bg-[#0f071a] flex flex-col">
    <header className="sticky top-0 z-30 bg-[#0f071a]/80 backdrop-blur-md px-6 py-4 border-b border-white/5 flex items-center gap-4">
      <button aria-label={ar ? 'رجوع' : 'Back'} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/5" onClick={handleBack}><ArrowLeft className="w-6 h-6 rtl:rotate-180"/></button>
      {conversation && <>
        <ResilientImage kind="avatar" src={conversation.peer.avatarUrl} className="size-10 rounded-full object-cover" />
        <h1 className="laeeb-nickname min-w-0 truncate font-bold flex-1"><bdi>{conversation.peer.displayName}</bdi></h1>
      </>}
    </header>
    {loadError && <p role="alert">{ar ? 'تعذر فتح المحادثة أو تحديثها.' : 'Could not open or refresh the conversation.'} <button className="underline" onClick={() => setRevision(n => n + 1)}>{ar ? 'إعادة المحاولة' : 'Retry'}</button></p>}
    {!conversation && !loadError && <p role="status">{ar ? 'جارٍ التحميل…' : 'Loading conversation…'}</p>}
    {conversation && <>
      {authUser && <ChatOrderPanel orders={orders} userId={authUser.id} serverOffset={serverOffset}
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
        }}>{ar ? 'تحميل الرسائل السابقة' : 'Load older messages'}</button>}
        {historyError && <p role="alert">{ar ? 'تعذر تحميل الرسائل السابقة.' : 'Could not load older messages.'}</p>}
        {!messages.length && <p>{ar ? 'ابدأ المحادثة برسالة.' : 'Start the conversation with a message.'}</p>}
        {messages.map(message => <div key={message.sequence} className={`flex ${message.senderId === authUser?.id ? 'justify-end' : 'justify-start'}`}>
          <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${message.senderId === authUser?.id ? 'bg-purple-600 rounded-tr-sm' : 'bg-white/10 rounded-tl-sm'}`}>
            <p dir="auto" className="whitespace-pre-wrap break-words">{message.content}</p>
            <time className="text-xs text-gray-300">{new Date(message.createdAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</time>
          </div>
        </div>)}
      </div>
      <form onSubmit={submit} className="p-4 bg-[#1a0b2e] border-t border-white/10 flex items-center gap-3">
        <textarea rows={1} className="min-w-0 flex-1 rounded-2xl bg-white/5 border border-white/10 p-3 resize-none" placeholder={ar?'اكتب رسالة…':'Type a message…'} aria-label={ar ? 'رسالة' : 'Message'} maxLength={2000} value={draft} disabled={busy} onChange={event => setDraft(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void submit(event as unknown as React.FormEvent);}}} />
        <button aria-label={ar ? 'إرسال' : 'Send'} className="size-11 shrink-0 rounded-full bg-purple-600 text-white flex items-center justify-center disabled:opacity-50" disabled={busy || !draft.trim()}><Send className="w-5 h-5"/></button>
      </form>
      {sendError && <p role="alert">{ar ? 'تعذر الإرسال. يمكنك المحاولة مجدداً.' : 'Could not send. Your draft is kept; try again.'}</p>}
    </>}
  </section>;
}
