import React, { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Avatar, Copy, PageHeader, Row, Segments, SignInPrompt, Status, styles, colors } from '../../components/ui';
import { useApp } from '../../providers/app-provider';
import { api } from '../../lib/runtime';
import { formatNumber, formatOrderTime } from '../../lib/locale';
import { mergeOrderPages, orderIsLive, unitKey, type MobileOrder, type OrderPage } from '../../lib/orders';

type Role = 'buyer' | 'companion';
export default function Orders() {
  const params = useLocalSearchParams<{ role?: string }>();
  const { t, locale, user } = useApp();
  const [role, setRole] = useState<Role>(params.role === 'companion' ? 'companion' : 'buyer');
  const [items, setItems] = useState<MobileOrder[]>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const paging = useRef({ generation: 0, cursor: null as string | null, loading: false });
  const load = useCallback(async (reset: boolean) => {
    const state = paging.current;
    if (!reset && (state.loading || !state.cursor)) return;
    const generation = reset ? ++state.generation : state.generation;
    state.loading = true; setLoading(true); setFailed(false);
    try {
      const page = await api.request<OrderPage>('/api/orders?limit=20&role=' + role + (!reset && state.cursor ? '&cursor=' + encodeURIComponent(state.cursor) : ''));
      if (generation !== state.generation) return;
      state.cursor = page.nextCursor;
      setItems(current => reset ? page.items : mergeOrderPages(current ?? [], page.items));
    } catch { if (generation === state.generation) setFailed(true); }
    finally { if (generation === state.generation) { state.loading = false; setLoading(false); } }
  }, [role]);
  useFocusEffect(useCallback(() => { if (user) void load(true); }, [load, user]));
  const pick = (next: Role) => { if (next !== role) { setItems(undefined); setRole(next); } };
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={t('mobile.myOrders')} />
    {!user ? <SignInPrompt /> : <>
      {user.role === 'PLAYER' && <View style={{ paddingHorizontal: 22 }}><Segments value={role} onChange={pick} options={[['buyer', t('mobile.rolePlaced')], ['companion', t('mobile.roleReceived')]]} /></View>}
      <FlatList testID="orders-screen" data={items ?? []} keyExtractor={item => item.id} contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 32 }}
        ItemSeparatorComponent={() => <View style={styles.divider} />} refreshing={Boolean(items) && loading} onRefresh={() => { void load(true); }}
        onEndReachedThreshold={0.4} onEndReached={() => { void load(false); }}
        ListEmptyComponent={<Status loading={!items && !failed} error={failed} retry={() => { void load(true); }} empty={Boolean(items)} emptyKey="mobile.emptyOrders" />}
        ListFooterComponent={items?.length && failed ? <Status error retry={() => { void load(true); }} /> : undefined}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={item.serviceName + ', ' + t(`mobile.status.${item.status}`)} testID={'order-row-' + item.id}
          onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.id } })} style={({ pressed }) => ({ paddingVertical: 16, opacity: pressed ? 0.7 : 1 })}>
          <Row style={{ gap: 14 }}><Avatar uri={item.peer.avatarUrl} />
            <View style={{ flex: 1, gap: 4 }}><Copy numberOfLines={1} style={{ fontWeight: '700', fontSize: 16 }}>{item.peer.username ?? t('mobile.deletedUser')}</Copy>
              <Copy numberOfLines={1} style={styles.muted}>{item.serviceName} · {formatNumber(locale, item.quantity)} × {t(unitKey(item.serviceUnit))}</Copy>
              <Copy style={[styles.muted, { fontSize: 12, writingDirection: 'ltr' }]}>{formatOrderTime(item.createdAt)}</Copy></View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}><Copy style={{ fontSize: 13, fontWeight: '700', color: orderIsLive(item.status) ? colors.accent : colors.muted }}>{t(`mobile.status.${item.status}`)}</Copy>
              <Copy style={{ fontSize: 13 }}>{formatNumber(locale, item.totalPrice)} {t(item.totalPrice === 1 ? 'mobile.coin' : 'mobile.coins')}</Copy></View></Row>
        </Pressable>} />
    </>}
  </SafeAreaView>;
}
