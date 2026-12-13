import { giftText } from '../components/giftCopy';
import { intlLocale } from '../i18n/format';
import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useState } from 'react';
import type { ConversationSummary } from '@shared/directMessages';
import { useApp } from '../app/AppContext';
import { ResilientImage } from '../components/ResilientImage';
import { businessApi } from '../services/businessApi';

import { Clock3, Gamepad2, Hourglass, ShoppingBag, Users, MessageCircle } from 'lucide-react';
import { OriginalOrders } from '../original/OriginalOrders';
import { SectionTabs } from '../components/SectionNavigation';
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
  const { authToken, navigateTo, locale, imTab, setImTab, mutualFollowers, openCommunityProfile, relationProfile } = useApp();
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
  const hasActivity = rows.some(row => row.unreadCount > 0 || row.hasNewOrder);
  const orderBadges = {
    CREATED: { label: localizeStatic("New order", "طلب جديد"), Icon: ShoppingBag, tone: 'border-violet-400/45 bg-violet-500/25 text-violet-100' },
    ACCEPTED: { label: localizeStatic("Awaiting start", "بانتظار البدء"), Icon: Clock3, tone: 'border-violet-400/25 bg-violet-500/12 text-violet-200' },
    IN_SERVICE: { label: localizeStatic("In service", "الخدمة جارية"), Icon: Gamepad2, tone: 'border-emerald-400/25 bg-emerald-500/12 text-emerald-200' },
    AWAITING_COMPLETION: { label: localizeStatic("Awaiting settlement", "قيد التسوية"), Icon: Hourglass, tone: 'border-amber-400/25 bg-amber-500/12 text-amber-200' },
  };
  return <section key="im" className="px-4 pb-4 sm:px-6">
    <SectionTabs label={localizeStatic("Messages and orders", "الرسائل والطلبات")} selected={imTab} onSelect={setImTab} options={[
      { id: 'MESSAGE', label: localizeStatic("Message", "الرسائل"), activity: hasActivity ? (localizeStatic("New activity", "نشاط جديد")) : undefined },
      { id: 'FRIENDS', label: localizeStatic("Friends", "الأصدقاء") },
      { id: 'ORDER', label: localizeStatic("Order", "الطلبات") },
    ]} />
    {imTab === 'ORDER' ? <div className="mt-2"><OriginalOrders embedded /></div> : imTab==='FRIENDS' && mutualFollowers.length ? <div className="mt-4 space-y-1">
      {mutualFollowers.map(person => {
        const chat = rows.find(row => relationProfile(row.peer.id) === person.id);
        return <div key={person.id} className="flex min-h-[76px] items-center gap-3 rounded-xl px-1.5 py-3 hover:bg-white/5">
          <button onClick={() => openCommunityProfile(person.id)} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-start">
            <ResilientImage kind="avatar" src={person.avatarUrl} className="size-12 shrink-0 rounded-full object-cover" />
            <strong className="laeeb-nickname truncate text-base"><bdi>{person.name}</bdi></strong>
          </button>
          {<button aria-label={(localizeStatic("Message ", "مراسلة ")) + person.name} onClick={() => navigateTo('IM_DETAIL', chat ? {conversationId: chat.id} : {userId: person.userId ?? person.id})}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-purple-300"><MessageCircle size={20}/></button>}
        </div>;
      })}
    </div> : imTab==='FRIENDS'?<div className="py-20 text-center space-y-4"><div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto border border-white/5"><Users className="w-8 h-8 text-gray-600"/></div><p className="text-gray-500 font-bold">{localizeStatic("No mutual follows yet.", "لا يوجد أصدقاء بعد.")}</p></div>:<>
      <div className="mt-4 space-y-1">
        {loading && <p role="status">{localizeStatic("Loading conversations…", "جارٍ التحميل…")}</p>}
        {failed && <p role="alert">{localizeStatic("Could not load conversations.", "تعذر تحميل المحادثات.")} <button className="underline" onClick={() => setRevision(n => n + 1)}>{localizeStatic("Retry", "إعادة المحاولة")}</button></p>}
        {rows.map(row => {
          const badge = row.orderStatus ? orderBadges[row.orderStatus] : undefined;
          const lastMessageAt = row.lastMessage ? new Date(row.lastMessage.createdAt) : null;
          const messageTime = lastMessageAt && Number.isFinite(lastMessageAt.getTime()) ? lastMessageAt : null;
          return <button
            type="button"
            key={row.id}
            onClick={() => navigateTo('IM_DETAIL', { conversationId: row.id })}
            className="flex min-h-[76px] w-full items-center gap-3 rounded-xl px-1.5 py-3 text-start transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-purple-400"
          >
            <ResilientImage kind="avatar" src={row.peer.avatarUrl} className="size-12 shrink-0 rounded-full object-cover" />
            <span className="min-w-0 flex-1 space-y-1">
              <span className="flex min-w-0 items-baseline justify-between gap-2">
                <strong className="laeeb-nickname min-w-0 flex-1 truncate text-base font-bold"><bdi>{row.peer.deleted || row.deletedSenderIds?.includes(row.peer.id) ? accountDeletionCopy(locale).deletedAccount : row.peer.displayName}</bdi></strong>
                {messageTime && <time dateTime={messageTime.toISOString()} className="shrink-0 text-xs tabular-nums text-gray-400">
                  <bdi>{formatConversationTime(messageTime, now, locale)}</bdi>
                </time>}
              </span>
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-start text-sm text-gray-400" dir="auto">
                  {row.lastMessage?.deletedAt ? accountDeletionCopy(locale).deletedMessage : row.lastMessage?.gift ? giftText(row.lastMessage.gift, locale) : row.lastMessage?.content ?? localizeStatic('New conversation', 'محادثة جديدة')}
                </span>
                {badge && <span className={`inline-flex max-w-[55%] shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-bold leading-tight ${badge.tone}`}>
                  <badge.Icon className="size-3 shrink-0" aria-hidden="true" />
                  <span>{badge.label}</span>
                </span>}
                {!!row.unreadCount && <span className="shrink-0 rounded-full bg-purple-600 px-1.5 py-0.5 text-center text-[10px] font-bold text-white"
                  aria-label={localizeStatic("{0} unread", "{0} غير مقروءة", {0: row.unreadCount})}>{row.unreadCount > 99 ? '99+' : row.unreadCount}</span>}
              </span>
            </span>
          </button>;
        })}
      </div>
    </>}
  </section>;
}
