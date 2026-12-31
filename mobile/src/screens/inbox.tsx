import React, { useCallback, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Avatar, Copy, Row, Segments, SignInPrompt, Status, TabTitle, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { api } from '../lib/runtime';
import { formatDateTime, formatNumber, formatOrderTime } from '../lib/locale';
import type { ConversationSummary } from '../../../shared/directMessages';
import type { InboxNotification } from '../../../shared/tickets';
import { noticeView, supportCopy } from '../lib/support';
import { SocialNotifications } from './community-more';

type OrderNotification = Extract<InboxNotification, { kind: 'ORDER_CHANGED' }>;
type Notice = Exclude<InboxNotification, { kind: 'ORDER_CHANGED' }>;
type Tab = 'messages' | 'orders' | 'system' | 'social';
/** Messages tab: one-to-one conversations, and the order updates from the system inbox. Push stays off. */
export default function Inbox() {
  const { t, locale, user } = useApp();
  const [tab, setTab] = useState<Tab>('messages');
  const [conversations, setConversations] = useState<ConversationSummary[]>();
  const [notifications, setNotifications] = useState<OrderNotification[]>();
  const [notices, setNotices] = useState<Notice[]>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setFailed(false);
    try {
      if (tab === 'messages') setConversations(await api.request<ConversationSummary[]>('/api/conversations'));
      else if (tab !== 'social') {
        const rows = await api.request<InboxNotification[]>('/api/notifications/system?includeOrders=true');
        setNotifications(rows.filter((item): item is OrderNotification => item.kind === 'ORDER_CHANGED'));
        setNotices(rows.filter((item): item is Notice => item.kind !== 'ORDER_CHANGED' && Boolean(noticeView(locale, item))));
      }
    } catch { setFailed(true); } finally { setLoading(false); }
  }, [tab, locale]);
  useFocusEffect(useCallback(() => { if (user) void load(); }, [load, user]));
  // Rows are marked one by one, so a notice this app has no words for stays unread.
  const markRead = (ids: string[]) => {
    setNotifications(rows => rows?.map(row => ids.includes(row.id) ? { ...row, read: true } : row));
    setNotices(rows => rows?.map(row => ids.includes(row.id) ? { ...row, read: true } : row));
    void Promise.all(ids.map(id => api.request('/api/notifications/system/read', { method: 'PUT', body: { id } }))).catch(() => { void load(); });
  };
  const unread = (tab === 'system' ? notices : notifications)?.filter(row => !row.read).map(row => row.id) ?? [];
  const shown = tab === 'messages' ? conversations : tab === 'orders' ? notifications : notices;
  const readAll = unread.length ? <Pressable accessibilityRole="button" testID="notifications-read-all" onPress={() => markRead(unread)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end' }}><Copy style={{ color: colors.accent, fontSize: 13, fontWeight: '700' }}>{t('mobile.markAllRead')}</Copy></Pressable> : undefined;
  const status = <Status loading={!shown && !failed} error={failed} retry={() => { void load(); }} empty={Boolean(shown)} emptyKey={tab === 'messages' ? 'mobile.emptyChats' : 'mobile.emptyNotifications'} />;
  const noNotices = shown && tab === 'system' ? <View style={styles.status}><Copy>{supportCopy(locale).systemNotificationsEmpty}</Copy></View> : status;
  const list = { contentContainerStyle: { paddingHorizontal: 22, paddingBottom: 32 }, ItemSeparatorComponent: () => <View style={styles.divider} />,
    refreshing: Boolean(shown) && loading, onRefresh: () => { void load(); }, ListEmptyComponent: status };
  return <SafeAreaView edges={['top']} style={styles.page}><TabTitle title={t('mobile.messages')} />
    <View style={{ paddingHorizontal: 22, gap: 14 }}><Copy style={styles.title}>{t('mobile.messages')}</Copy>
      {user && <Segments value={tab} onChange={setTab} options={[['messages', t('mobile.messages')], ['orders', t('mobile.tabOrders')], ['system', t('mobile.tabSystem')], ['social', t('mobile.tabSocial')]]} />}</View>
    {!user ? <SignInPrompt /> : tab === 'social' ? <ScrollView><SocialNotifications /></ScrollView> : tab === 'messages'
      ? <FlatList testID="conversations-screen" data={conversations ?? []} keyExtractor={item => item.id} {...list}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={item.peer.displayName} testID={'conversation-' + item.id}
          onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })} style={({ pressed }) => ({ paddingVertical: 14, opacity: pressed ? 0.7 : 1 })}>
          <Row style={{ gap: 14 }}><Avatar uri={item.peer.avatarUrl} size={50} />
            <View style={{ flex: 1, gap: 4 }}><Row style={{ justifyContent: 'space-between', gap: 10 }}><Copy numberOfLines={1} style={{ flexShrink: 1, fontWeight: '700', fontSize: 16 }}>{item.peer.deleted ? t('mobile.deletedUser') : item.peer.displayName}</Copy>
              <Copy style={{ fontSize: 12, color: colors.muted }}>{formatDateTime(locale, item.updatedAt)}</Copy></Row>
              <Row style={{ justifyContent: 'space-between', gap: 10 }}><Copy numberOfLines={1} style={[styles.muted, { flex: 1 }]}>{item.lastMessage ? item.lastMessage.deletedAt ? t('mobile.deletedMessage') : item.lastMessage.content || (item.lastMessage.gift ? '🎁' : '') : item.orderStatus ? t(`mobile.status.${item.orderStatus}`) : ''}</Copy>
                {item.unreadCount > 0 && <Copy accessibilityLabel={formatNumber(locale, item.unreadCount) + ' ' + t('mobile.unread')} style={{ fontSize: 12, fontWeight: '700', color: colors.accent }}>{formatNumber(locale, item.unreadCount)}</Copy>}</Row></View></Row>
        </Pressable>} />
      : tab === 'system' ? <FlatList testID="notices-screen" data={notices ?? []} keyExtractor={item => item.id} {...list} ListEmptyComponent={noNotices} ListHeaderComponent={readAll}
        renderItem={({ item }) => { const view = noticeView(locale, item); if (!view) return null; return <Pressable accessibilityRole="button" accessibilityLabel={view.title} testID={'notice-' + item.id}
          onPress={() => { if (!item.read) markRead([item.id]); if (view.open) router.push(view.open); }} style={({ pressed }) => ({ paddingVertical: 16, opacity: pressed ? 0.7 : 1 })}>
          <Row style={{ gap: 12 }}><View accessibilityLabel={item.read ? undefined : t('mobile.unread')} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: item.read ? 'transparent' : colors.brand }} />
            <View style={{ flex: 1, gap: 4 }}><Copy style={{ fontWeight: item.read ? '500' : '700' }}>{view.title}</Copy>
              {view.preview ? <Copy numberOfLines={2} style={styles.muted}>{view.preview}</Copy> : null}
              <Copy style={{ fontSize: 12, color: colors.muted, writingDirection: 'ltr' }}>{formatOrderTime(item.timestamp)}</Copy></View></Row>
        </Pressable>; }} />
      : <FlatList testID="notifications-screen" data={notifications ?? []} keyExtractor={item => item.id} {...list}
        ListHeaderComponent={readAll}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={t(`mobile.notify.${item.orderEvent}`)} testID={'notification-' + item.id}
          onPress={() => { if (!item.read) markRead([item.id]); router.push({ pathname: '/order/[id]', params: { id: item.orderId } }); }} style={({ pressed }) => ({ paddingVertical: 16, opacity: pressed ? 0.7 : 1 })}>
          <Row style={{ gap: 12 }}><View accessibilityLabel={item.read ? undefined : t('mobile.unread')} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: item.read ? 'transparent' : colors.brand }} />
            <View style={{ flex: 1, gap: 4 }}><Copy style={{ fontWeight: item.read ? '500' : '700' }}>{t(`mobile.notify.${item.orderEvent}`)}</Copy>
              <Copy style={{ fontSize: 12, color: colors.muted, writingDirection: 'ltr' }}>{formatOrderTime(item.timestamp)}</Copy></View></Row>
        </Pressable>} />}
  </SafeAreaView>;
}
