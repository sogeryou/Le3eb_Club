import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { Action, Copy, Header, Row, Status, TextLink, styles, colors } from '../../components/ui';
import { useApp } from '../../providers/app-provider';
import { useResource } from '../../lib/use-resource';
import { api, assetUrl } from '../../lib/runtime';
import { orderErrorKey } from '../../lib/orders';
import { RelationActions } from '../../screens/people';
import { chatAllowed } from '../../lib/social';
import type { ProfilePerson } from '../../../../shared/social';
import type { ConversationSummary } from '../../../../shared/directMessages';
import type { MobileMessageKey } from '../../../../shared/mobileMessages';
import { formatDate, formatNumber } from '../../lib/locale';
import type { PublicCompanion } from '../../../../shared/contracts';

export default function CompanionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale, user } = useApp();
  const resource = useResource<PublicCompanion>('/api/companions/' + encodeURIComponent(id), { auth: Boolean(user) });
  const companion = resource.data;
  const [chatError, setChatError] = React.useState<MobileMessageKey>();
  // A companion cannot order from or message their own listing.
  const own = Boolean(user && companion?.userId === user.id);
  const person = useResource<ProfilePerson>('/api/community/people/' + encodeURIComponent(companion?.userId ?? ''), { auth: true, enabled: Boolean(user && !own && companion?.userId) });
  const order = (serviceId: string) => router.push(user ? { pathname: '/order/confirm', params: { companionId: id, serviceId } } : '/login');
  const chat = () => {
    if (!user) { router.push('/login'); return; }
    setChatError(undefined);
    void api.request<ConversationSummary>('/api/conversations', { method: 'POST', body: { companionId: id } })
      .then(conversation => router.push({ pathname: '/chat/[id]', params: { id: conversation.id } }), failure => setChatError(orderErrorKey(failure)));
  };
  const unit = (value: string) => t(value === 'hour' ? 'mobile.hour' : value === 'game' || value === 'match' ? 'mobile.game' : value === 'round' ? 'mobile.round' : 'mobile.session');
  return <SafeAreaView edges={['top']} style={styles.page}><Header back /><ScrollView testID="companion-screen" contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
    <Status loading={resource.loading && !companion} error={resource.error} retry={resource.retry} />
    {companion && <>
      <View style={[styles.card, { gap: 15 }]}><Image source={assetUrl(companion.avatarUrl)} style={{ width: '100%', height: 190, borderRadius: 15, backgroundColor: colors.border }} contentFit="cover" /><Copy style={styles.title}>{companion.displayName}</Copy><Copy style={{ color: colors.purple }}>{companion.gameName}</Copy><Row style={{ justifyContent: 'space-between' }}><Copy style={{ color: companion.availability === 'ONLINE' ? colors.ok : colors.muted }}>{t(companion.availability === 'ONLINE' ? 'mobile.online' : companion.availability === 'BUSY' ? 'mobile.busy' : 'mobile.offline')}</Copy><Copy>{companion.rating === null ? t('mobile.unrated') : '★ ' + formatNumber(locale, companion.rating)}</Copy></Row><Copy style={styles.muted}>{formatNumber(locale, companion.completedOrderCount)} {t(companion.completedOrderCount === 1 ? 'mobile.completedGame' : 'mobile.orders')}</Copy></View>
      {!own && (chatAllowed(person.data)
        ? <View style={{ gap: 10 }}><Action testID="companion-chat" label={t('mobile.chat')} secondary onPress={chat} />{chatError && <Copy accessibilityRole="alert" style={{ color: colors.danger }}>{t(chatError)}</Copy>}</View>
        : <Copy testID="companion-chat-unavailable" style={{ color: colors.muted }}>{t('mobile.chatUnavailable')}</Copy>)}
      {user && !own && companion.userId && <RelationActions userId={companion.userId} name={companion.displayName} onBlocked={() => router.back()} />}
      <Copy style={styles.section}>{t('mobile.about')}</Copy><Copy style={{ lineHeight: 24 }}>{companion.intro}</Copy>
      <Copy style={styles.section}>{t('mobile.services')}</Copy>
      {!companion.services?.length && <Status empty emptyKey="mobile.emptyServices" />}
      {companion.services?.map(service => <View key={service.id} style={[styles.card, { gap: 10 }]}><Copy style={styles.name}>{service.name}</Copy><Copy style={{ color: colors.accent }}>{formatNumber(locale, service.unitPrice)} / {unit(service.unit)}</Copy>{!own && <Action testID={'order-service-' + service.id} label={t('mobile.orderNow')} disabled={companion.availability !== 'ONLINE'} onPress={() => order(service.id)} />}</View>)}
      <Copy style={styles.section}>{t('mobile.reviews')} · {formatNumber(locale, companion.reviewCount)}</Copy>
      {!companion.reviews?.length && <Status empty emptyKey="mobile.emptyReviews" />}
      {companion.reviews?.map(review => <View key={review.id} style={[styles.card, { gap: 10 }]}><Row style={{ justifyContent: 'space-between' }}><Copy>{review.displayName ?? t('mobile.me')}</Copy><Copy style={{ color: colors.gold }}>★ {formatNumber(locale, review.rating)}</Copy></Row><Copy>{review.content}</Copy><Copy style={styles.muted}>{formatDate(locale, review.createdAt)}</Copy></View>)}
      {user && !own && <View style={{ alignItems: 'center' }}><TextLink testID="companion-report" label={t('mobile.report')} onPress={() => router.push({ pathname: '/report', params: { targetType: companion.userId ? 'USER' : 'COMPANION', targetId: companion.userId ?? companion.id, name: companion.displayName } })} /></View>}
    </>}
  </ScrollView></SafeAreaView>;
}
