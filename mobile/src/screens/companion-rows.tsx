import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, Coin, Copy, Icon, Row, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { formatNumber } from '../lib/locale';
import { unitKey } from '../lib/discovery';
import type { PublicCompanion } from '../../../shared/contracts';

const openProfile = (id: string) => router.push({ pathname: '/companion/[id]', params: { id } });
/** Opens the order page, or sign-in first for a visitor. */
export function useBook() {
  const { user } = useApp();
  return (companionId: string, serviceId?: string) => router.push(user ? { pathname: '/order/confirm', params: serviceId ? { companionId, serviceId } : { companionId } } : '/login');
}
const stars = (value: number) => value.toFixed(1);

/** Home's companion row (web CompanionRow): round picture, name, rating and game, price, and a round book key. */
export function CompanionRow({ companion }: { companion: PublicCompanion }) {
  const { t, locale } = useApp();
  const book = useBook();
  return <Pressable accessibilityRole="button" accessibilityLabel={companion.displayName} testID={'companion-' + companion.id} onPress={() => openProfile(companion.id)}>
    <Row style={{ minHeight: 72, paddingVertical: 10, gap: 12 }}>
      <Avatar uri={companion.avatarUrl} size={52} />
      <View style={{ flex: 1 }}>
        <Copy numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', lineHeight: 22 }}>{companion.displayName}</Copy>
        <Row style={{ gap: 4 }}>
          {companion.rating ? <><Icon name="star" size={14} color={colors.gold} /><Copy style={{ fontSize: 13, color: colors.muted }}>{stars(companion.rating)}</Copy>{companion.gameName ? <Copy style={{ fontSize: 13, color: colors.muted }}>·</Copy> : null}</> : null}
          <Copy numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, color: colors.muted }}>{companion.gameName}</Copy>
        </Row>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Row style={{ gap: 4 }}><Coin size={14} /><Copy style={{ fontSize: 16, fontWeight: '700', lineHeight: 20 }}>{formatNumber(locale, companion.hourlyRate)}</Copy></Row>
        <Copy style={{ fontSize: 12, color: colors.faint, lineHeight: 15 }}>{t(unitKey(companion.serviceUnit, 'per'))}</Copy>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('v4.book').replace('{0}', companion.displayName)} testID={'book-' + companion.id} onPress={() => book(companion.id)}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandSoft, opacity: pressed ? 0.7 : 1 })}><Icon name="gamepad" size={18} color={colors.accent} /></Pressable>
    </Row></Pressable>;
}

/** A game page's companion row (web GameCompanionRow): square picture, name and rating, orders, and a price key that books. */
export function GameCompanionRow({ companion }: { companion: PublicCompanion }) {
  const { t, locale } = useApp();
  const book = useBook();
  return <Pressable accessibilityRole="button" accessibilityLabel={companion.displayName} testID={'companion-' + companion.id} onPress={() => openProfile(companion.id)}>
    <Row style={{ paddingVertical: 16, gap: 12 }}>
      <Avatar uri={companion.avatarUrl} size={72} radius={16} />
      <View style={{ flex: 1 }}>
        <Row style={{ gap: 6, alignItems: 'baseline' }}>
          <Copy numberOfLines={2} style={{ flexShrink: 1, fontSize: 17, fontWeight: '700', lineHeight: 24 }}>{companion.displayName}</Copy>
          {companion.rating ? <><Copy style={{ fontSize: 15, lineHeight: 24, color: colors.gold }}>★</Copy><Copy style={{ fontSize: 13, fontWeight: '600', lineHeight: 24, color: colors.muted }}>{stars(companion.rating)}</Copy></> : null}
        </Row>
        {companion.gamePreferences?.rank ? <Copy numberOfLines={1} style={{ fontSize: 14 }}>{companion.gamePreferences.rank}</Copy> : null}
        <Copy style={{ fontSize: 13, color: colors.muted }}>{formatNumber(locale, companion.completedOrderCount)} {t('v4.ordersCount')}</Copy>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('v4.book').replace('{0}', companion.displayName)} testID={'book-' + companion.id} onPress={() => book(companion.id)}
        style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 10, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: pressed ? colors.border : colors.card })}>
        <Coin size={14} /><Copy style={{ fontSize: 16, fontWeight: '700' }}>{formatNumber(locale, companion.hourlyRate)}</Copy><Copy style={{ fontSize: 12, fontWeight: '600', color: colors.faint }}>{t(unitKey(companion.serviceUnit, 'suffix'))}</Copy>
      </Pressable>
    </Row></Pressable>;
}
