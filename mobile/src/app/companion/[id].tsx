import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { Copy, Header, Row, Status, styles, colors } from '../../components/ui';
import { useApp } from '../../providers/app-provider';
import { useResource } from '../../lib/use-resource';
import { assetUrl } from '../../lib/runtime';
import { formatDate, formatNumber } from '../../lib/locale';
import type { PublicCompanion } from '../../../../shared/contracts';

export default function CompanionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, locale } = useApp();
  const resource = useResource<PublicCompanion>('/api/companions/' + encodeURIComponent(id));
  const companion = resource.data;
  const unit = (value: string) => t(value === 'hour' ? 'mobile.hour' : value === 'game' ? 'mobile.game' : value === 'round' ? 'mobile.round' : 'mobile.session');
  return <SafeAreaView edges={['top']} style={styles.page}><Header back /><ScrollView testID="companion-screen" contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
    <Status loading={resource.loading && !companion} error={resource.error} retry={resource.retry} />
    {companion && <>
      <View style={[styles.card, { gap: 15 }]}><Image source={assetUrl(companion.avatarUrl)} style={{ width: '100%', height: 190, borderRadius: 15, backgroundColor: colors.border }} contentFit="cover" /><Copy style={styles.title}>{companion.displayName}</Copy><Copy style={{ color: colors.purple }}>{companion.gameName}</Copy><Row style={{ justifyContent: 'space-between' }}><Copy style={{ color: colors.accent }}>{t(companion.availability === 'ONLINE' ? 'mobile.online' : companion.availability === 'BUSY' ? 'mobile.busy' : 'mobile.offline')}</Copy><Copy>{companion.rating === null ? t('mobile.unrated') : '★ ' + formatNumber(locale, companion.rating)}</Copy></Row><Copy style={styles.muted}>{formatNumber(locale, companion.completedOrderCount)} {t('mobile.orders')}</Copy></View>
      <Copy style={styles.section}>{t('mobile.about')}</Copy><Copy style={{ lineHeight: 24 }}>{companion.intro}</Copy>
      <Copy style={styles.section}>{t('mobile.services')}</Copy>
      {!companion.services?.length && <Status empty emptyKey="mobile.emptyServices" />}
      {companion.services?.map(service => <View key={service.id} style={[styles.card, { gap: 10 }]}><Copy style={styles.name}>{service.name}</Copy><Copy style={{ color: colors.accent }}>{formatNumber(locale, service.unitPrice)} / {unit(service.unit)}</Copy></View>)}
      <Copy style={styles.section}>{t('mobile.reviews')} · {formatNumber(locale, companion.reviewCount)}</Copy>
      {!companion.reviews?.length && <Status empty emptyKey="mobile.emptyReviews" />}
      {companion.reviews?.map(review => <View key={review.id} style={[styles.card, { gap: 10 }]}><Row style={{ justifyContent: 'space-between' }}><Copy>{review.displayName ?? t('mobile.me')}</Copy><Copy style={{ color: colors.accent }}>★ {formatNumber(locale, review.rating)}</Copy></Row><Copy>{review.content}</Copy><Copy style={styles.muted}>{formatDate(locale, review.createdAt)}</Copy></View>)}
    </>}
  </ScrollView></SafeAreaView>;
}
