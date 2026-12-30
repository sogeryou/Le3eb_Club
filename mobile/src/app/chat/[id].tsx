import React, { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { Copy, Input, PageHeader, Row, SignInPrompt, Status, styles, colors } from '../../components/ui';
import { useApp } from '../../providers/app-provider';
import { api } from '../../lib/runtime';
import { formatTime } from '../../lib/locale';
import { buildTimeline, lastSequence, mergeMessages } from '../../lib/chat';
import { GiftPanel } from '../../screens/gifts';
import type { ConversationOrderEvent, ConversationSummary, DirectMessage, MessagePage } from '../../../../shared/directMessages';

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale, user } = useApp();
  const path = '/api/conversations/' + encodeURIComponent(id);
  const [conversation, setConversation] = useState<ConversationSummary>();
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [events, setEvents] = useState<ConversationOrderEvent[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [gifting, setGifting] = useState(false);
  const state = useRef({ last: 0, first: 0, read: 0, loaded: false, busy: false, retry: undefined as { content: string; clientId: string } | undefined });
  const apply = useCallback((page: MessagePage, older: boolean | undefined) => {
    setConversation(page.conversation); setEvents(page.orderEvents);
    if (older !== undefined) setHasOlder(page.hasOlder);
    if (page.messages.length) {
      state.current.last = Math.max(state.current.last, lastSequence(page.messages));
      state.current.first = Math.min(state.current.first || Infinity, page.messages[0].sequence);
      setMessages(current => mergeMessages(current, page.messages));
    }
    const through = state.current.last;
    if (through > state.current.read) {
      state.current.read = through;
      void api.request(path + '/read', { method: 'POST', body: { through } }).catch(() => { state.current.read = 0; });
    }
  }, [path]);
  // First the latest page, then only what arrived after the last message shown.
  const sync = useCallback(async () => {
    const current = state.current;
    if (current.busy) return;
    current.busy = true;
    try {
      const initial = !current.loaded;
      apply(await api.request<MessagePage>(path + '/messages?' + (initial ? 'limit=50' : 'limit=100&after=' + current.last)), initial ? false : undefined);
      current.loaded = true; setFailed(false);
    } catch { if (!current.loaded) setFailed(true); } finally { current.busy = false; }
  }, [apply, path]);
  useFocusEffect(useCallback(() => {
    if (!user) return;
    void sync();
    const timer = setInterval(() => { void sync(); }, 4000);
    return () => clearInterval(timer);
  }, [sync, user]));
  const loadOlder = async () => {
    try { apply(await api.request<MessagePage>(path + '/messages?limit=50&before=' + state.current.first), true); } catch { /* the button stays; tap again */ }
  };
  const send = async () => {
    const content = text.trim();
    if (!content || sending) return;
    // A retry of the same text reuses its id, so a message whose reply was lost is not sent twice.
    const pending = state.current.retry?.content === content ? state.current.retry : { content, clientId: Crypto.randomUUID() };
    state.current.retry = pending;
    setSending(true); setSendFailed(false);
    try {
      const message = await api.request<DirectMessage>(path + '/messages', { method: 'POST', body: pending });
      state.current.retry = undefined; setText('');
      setMessages(current => mergeMessages(current, [message]));
    } catch { setSendFailed(true); } finally { setSending(false); }
  };
  const timeline = useMemo(() => buildTimeline(messages, events, hasOlder).reverse(), [messages, events, hasOlder]);
  const loaded = Boolean(conversation);
  return <SafeAreaView edges={['top', 'bottom']} style={styles.page}><PageHeader title={conversation?.peer.deleted ? t('mobile.deletedUser') : conversation?.peer.displayName ?? t('mobile.chat')} />
    {!user ? <SignInPrompt /> : <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {!loaded ? <Status loading={!failed} error={failed} retry={() => { void sync(); }} /> : <>
        <FlatList testID="chat-screen" inverted data={timeline} keyExtractor={item => item.key} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 10 }} keyboardShouldPersistTaps="handled"
          ListFooterComponent={hasOlder ? <Pressable accessibilityRole="button" testID="chat-older" onPress={() => { void loadOlder(); }} style={{ minHeight: 44, justifyContent: 'center' }}><Copy style={[styles.muted, { textAlign: 'center' }]}>{t('mobile.loadOlder')}</Copy></Pressable> : undefined}
          renderItem={({ item }) => {
            if (item.type === 'event') return <Pressable accessibilityRole="button" testID={'chat-event-' + item.event.kind} onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.event.orderId } })} hitSlop={6} style={{ alignSelf: 'center', maxWidth: '85%' }}>
              <Copy style={[styles.muted, { textAlign: 'center', fontSize: 12, lineHeight: 16 }]}>{t(`mobile.event.${item.event.kind}`)} · {item.event.serviceName}</Copy></Pressable>;
            const mine = item.message.senderId === user.id;
            return <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', gap: 3 }}>
              <View style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, backgroundColor: mine ? colors.brand : colors.card }}>
                <Copy selectable={!item.message.deletedAt} style={{ writingDirection: 'auto', color: mine ? colors.onBrand : colors.text, lineHeight: 21, fontStyle: item.message.deletedAt ? 'italic' : 'normal' }}>{item.message.deletedAt ? t('mobile.deletedMessage') : item.message.content || (item.message.gift ? '🎁' : '')}</Copy></View>
              <Copy style={{ fontSize: 11, color: colors.muted, textAlign: mine ? 'right' : 'left', alignSelf: mine ? 'flex-end' : 'flex-start' }}>{formatTime(locale, item.at)}</Copy></View>;
          }} />
        {sendFailed && <Copy accessibilityRole="alert" style={{ color: colors.danger, paddingHorizontal: 16, paddingBottom: 6 }}>{t('mobile.sendFailed')}</Copy>}
        {conversation?.readOnly ? <Copy testID="chat-read-only" style={[styles.muted, { textAlign: 'center', padding: 16 }]}>{t('mobile.readOnly')}</Copy>
          : gifting && conversation?.peer.giftCompanionId ? <GiftPanel companionId={conversation?.peer.giftCompanionId} onClose={() => setGifting(false)} onSent={() => { setGifting(false); void sync(); }} />
          : <Row style={{ gap: 10, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'flex-end', borderTopWidth: 1, borderTopColor: colors.border }}>
            {conversation?.peer.giftCompanionId && <Pressable accessibilityRole="button" accessibilityLabel={t('mobile.gift')} testID="chat-gift" onPress={() => setGifting(true)} style={{ minHeight: 46, justifyContent: 'center', paddingHorizontal: 6 }}><Copy style={{ color: colors.accent, fontWeight: '700' }}>{t('mobile.gift')}</Copy></Pressable>}
            <Input testID="chat-input" accessibilityLabel={t('im.typeMessagePlaceholder')} placeholder={t('im.typeMessagePlaceholder')} value={text} onChangeText={setText} multiline maxLength={2000} style={{ flex: 1, minHeight: 46, maxHeight: 120, paddingVertical: 12, borderRadius: 23 }} />
            <Pressable accessibilityRole="button" accessibilityLabel={t('mobile.send')} testID="chat-send" disabled={sending || !text.trim()} onPress={() => { void send(); }} style={{ minHeight: 46, justifyContent: 'center', paddingHorizontal: 6, opacity: sending || !text.trim() ? 0.4 : 1 }}>
              <Copy style={{ color: colors.accent, fontWeight: '700' }}>{t('mobile.send')}</Copy></Pressable></Row>}
      </>}
    </KeyboardAvoidingView>}
  </SafeAreaView>;
}
