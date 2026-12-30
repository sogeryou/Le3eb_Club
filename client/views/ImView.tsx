import { greetingText } from '@shared/greetings';
import { useNotificationPreferences } from '../stores/notificationPreferences';
import { giftText } from '../components/giftCopy';
import { intlLocale } from '../i18n/format';
import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useState } from 'react';
import type { ConversationSummary } from '@shared/directMessages';
import { useApp } from '../app/AppContext';
import { ResilientImage } from '../components/ResilientImage';
import { businessApi } from '../services/businessApi';

import { motion } from 'motion/react';
import { OriginalOrders } from '../original/OriginalOrders';
import { accountDeletionCopy } from '../components/accountDeletionCopy';

function formatConversationTime(timestamp: Date, now: Date, locale: string) {
  if (timestamp.toDateString() === now.toDateString()) {
    return timestamp.toLocaleTimeString(intlLocale(locale), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  }
  return timestamp.toLocaleDateString(intlLocale(locale), {
    month: 'short',
    day: 'numeric',
    ...(timestamp.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

export function ImView() {
  const localizeStatic = useSourceCopy();
  const { authToken, navigateTo, locale, imTab, setImTab } = useApp();
  const [rows, setRows] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!authToken) return;
    setRows([]);
    setLoading(true);
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await businessApi.listConversations(authToken);
        if (active) { setRows(result); setFailed(false); }
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) { setLoading(false); timer = setTimeout(poll, 4000); }
      }
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [authToken, revision]);
  const now = new Date();
  // With Chat Messages switched off the conversations stay as they are, without the dots.
  const preferences = useNotificationPreferences(authToken);
  // A dot on Messages for unread messages; a dot on Orders for a customer order waiting to be accepted.
  const activity = localizeStatic("New activity", "نشاط جديد");
  const tabs = [
    { id: 'MESSAGE', label: localizeStatic("Messages", "الرسائل"), active: preferences.message && rows.some(row => row.unreadCount > 0) },
    { id: 'ORDER', label: localizeStatic("Orders", "الطلبات"), active: rows.some(row => row.hasNewOrder) },
  ] as const;
  return <section key="im">
    <div role="group" aria-label={localizeStatic("Messages and orders", "الرسائل والطلبات")} className="flex border-b border-line px-4">
      {tabs.map(tab => <button key={tab.id} type="button" aria-pressed={imTab === tab.id} onClick={() => setImTab(tab.id)}
        className={`relative flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 text-center text-[15px] font-bold focus-visible:outline-2 focus-visible:outline-brand-ink ${imTab === tab.id ? 'text-ink' : 'text-ink-3 hover:text-ink-2'}`}>
        <span className="truncate">{tab.label}</span>
        {tab.active && <>
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-red-500" />
          <span className="sr-only">{activity}</span>
        </>}
        {imTab === tab.id && <motion.span aria-hidden="true" data-tab-underline layoutId="im-tab-underline"
          className="pointer-events-none absolute inset-x-0 -bottom-px h-[3px] rounded-t-full bg-brand" />}
      </button>)}
    </div>
    {imTab === 'ORDER' ? <div className="px-4"><OriginalOrders embedded /></div> : <div className="px-4">
      {loading && <p role="status" className="py-3 text-sm text-ink-2">{localizeStatic("Loading conversations…", "جارٍ التحميل…")}</p>}
      {failed && <p role="alert" className="py-3 text-sm text-red-300">{localizeStatic("Could not load conversations.", "تعذر تحميل المحادثات.")} <button className="min-h-11 underline" onClick={() => setRevision(n => n + 1)}>{localizeStatic("Retry", "إعادة المحاولة")}</button></p>}
      {rows.map(row => {
        const lastMessageAt = row.lastMessage ? new Date(row.lastMessage.createdAt) : null;
        const messageTime = lastMessageAt && Number.isFinite(lastMessageAt.getTime()) ? lastMessageAt : null;
        const unread = row.unreadCount > 0;
        return <button
          type="button"
          key={row.id}
          onClick={() => navigateTo('IM_DETAIL', { conversationId: row.id })}
          className="flex w-full items-center gap-3 border-b border-line py-3 text-start focus-visible:outline-2 focus-visible:outline-brand-ink"
        >
          <ResilientImage kind="avatar" src={row.peer.avatarUrl} className="size-[54px] shrink-0 rounded-full object-cover" />
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-baseline justify-between gap-2">
              <strong className="laeeb-nickname min-w-0 flex-1 truncate text-[16.5px] font-bold"><bdi>{row.peer.deleted || row.deletedSenderIds?.includes(row.peer.id) ? accountDeletionCopy(locale).deletedAccount : row.peer.displayName}</bdi></strong>
              {messageTime && <time dateTime={messageTime.toISOString()} className="shrink-0 text-xs tabular-nums text-ink-3">
                <bdi>{formatConversationTime(messageTime, now, locale)}</bdi>
              </time>}
            </span>
            <span className={`mt-px block truncate text-start text-[14.5px] ${unread ? 'font-semibold text-ink' : 'text-ink-2'}`} dir="auto">
              {row.lastMessage?.deletedAt ? accountDeletionCopy(locale).deletedMessage : row.lastMessage?.gift ? giftText(row.lastMessage.gift, locale) : row.lastMessage?.greeting ? greetingText(locale, row.lastMessage.greeting.textId) : row.lastMessage?.content ?? localizeStatic('New conversation', 'محادثة جديدة')}
            </span>
          </span>
          {unread && preferences.message && <span className="size-2 shrink-0 rounded-full bg-brand" role="img"
            aria-label={localizeStatic("{0} unread", "{0} غير مقروءة", {0: row.unreadCount > 99 ? '99+' : row.unreadCount})} />}
        </button>;
      })}
      {!loading && !failed && !rows.length && <p className="py-14 text-center font-bold text-ink">{localizeStatic("No messages yet", "لا توجد رسائل بعد")}</p>}
    </div>}
  </section>;
}
