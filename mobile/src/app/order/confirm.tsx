import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { Action, Avatar, Copy, Line, PageHeader, Row, SignInPrompt, Status, styles, colors } from '../../components/ui';
import { useApp } from '../../providers/app-provider';
import { useResource } from '../../lib/use-resource';
import { api } from '../../lib/runtime';
import { formatNumber } from '../../lib/locale';
import { clampQuantity, orderErrorKey, orderTotal, unitKey, type MobileOrder } from '../../lib/orders';
import type { PublicCompanion } from '../../../../shared/contracts';
import type { MobileMessageKey } from '../../../../shared/mobileMessages';

export default function OrderConfirm() {
  const params = useLocalSearchParams<{ companionId: string; serviceId?: string }>();
  const { t, locale, user } = useApp();
  const signedIn = Boolean(user);
  const companion = useResource<PublicCompanion>('/api/companions/' + encodeURIComponent(params.companionId), { auth: true, enabled: signedIn });
  const wallet = useResource<{ balance: number }>('/api/wallet/balance', { auth: true, enabled: signedIn });
  const [serviceId, setServiceId] = useState(params.serviceId);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MobileMessageKey>();
  const services = companion.data?.services ?? [];
  const service = services.find(item => item.id === serviceId) ?? services[0];
  // One id per selection: a retry after a lost response returns the same order instead of a second one.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const requestId = useMemo(() => Crypto.randomUUID(), [service?.id, quantity]);
  const total = service ? orderTotal(service.unitPrice, quantity) : 0;
  const coins = (value: number) => formatNumber(locale, value) + ' ' + t(value === 1 ? 'mobile.coin' : 'mobile.coins');
  const place = async () => {
    if (!service || !companion.data || busy) return;
    setBusy(true); setError(undefined);
    try {
      const order = await api.request<MobileOrder>('/api/orders', { method: 'POST', body: { companionId: companion.data.id, serviceId: service.id, quantity, requestId } });
      router.replace({ pathname: '/order/[id]', params: { id: order.id } });
    } catch (failure) { setError(orderErrorKey(failure)); wallet.retry(); setBusy(false); }
  };
  return <SafeAreaView edges={['top', 'bottom']} style={styles.page}><PageHeader title={t('order.confirmTitle')} />
    {!signedIn ? <SignInPrompt /> : <><ScrollView testID="order-confirm-screen" contentContainerStyle={[styles.content, { paddingTop: 8 }]}>
      <Status loading={companion.loading && !companion.data} error={companion.error} retry={companion.retry} />
      {companion.data && service && <>
        <Row style={{ gap: 14 }}><Avatar uri={companion.data.avatarUrl} size={56} /><View style={{ flex: 1, gap: 3 }}><Copy style={styles.name}>{companion.data.displayName}</Copy><Copy style={styles.muted}>{companion.data.gameName}</Copy></View></Row>
        <View style={styles.divider} />
        <View style={{ gap: 12 }}><Copy style={styles.muted}>{t('mobile.service')}</Copy>
          {services.map(item => <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ selected: item.id === service.id }} accessibilityLabel={item.name} testID={'service-' + item.id} onPress={() => setServiceId(item.id)}>
            <Row style={{ justifyContent: 'space-between', gap: 12 }}><Row style={{ gap: 10, flexShrink: 1 }}><View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: item.id === service.id ? colors.brand : colors.border, alignItems: 'center', justifyContent: 'center' }}>{item.id === service.id && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brand }} />}</View><Copy style={{ flexShrink: 1, fontWeight: '600' }}>{item.name}</Copy></Row>
              <Copy style={styles.muted}>{formatNumber(locale, item.unitPrice)} / {t(unitKey(item.unit))}</Copy></Row></Pressable>)}
        </View>
        <Row style={{ justifyContent: 'space-between' }}><Copy style={styles.muted}>{t('order.quantity')} ({t(unitKey(service.unit))})</Copy>
          <Row style={{ gap: 6 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="−" testID="quantity-minus" disabled={quantity <= 1} onPress={() => setQuantity(value => clampQuantity(value - 1))} style={[stepper, { opacity: quantity <= 1 ? 0.4 : 1 }]}><Copy style={{ fontSize: 20 }}>−</Copy></Pressable>
            <Copy testID="quantity-value" style={{ minWidth: 36, textAlign: 'center', fontWeight: '700', fontSize: 17 }}>{formatNumber(locale, quantity)}</Copy>
            <Pressable accessibilityRole="button" accessibilityLabel="+" testID="quantity-plus" disabled={quantity >= 100} onPress={() => setQuantity(value => clampQuantity(value + 1))} style={[stepper, { opacity: quantity >= 100 ? 0.4 : 1 }]}><Copy style={{ fontSize: 20 }}>+</Copy></Pressable>
          </Row></Row>
        <View style={styles.divider} />
        <View style={{ gap: 12 }}>
          <Line label={t('mobile.unitPrice')} value={coins(service.unitPrice)} />
          <Line label={t('mobile.total')} value={coins(total)} strong />
          {wallet.data && <Line label={t('mobile.balance')} value={coins(wallet.data.balance)} />}
        </View>
        <Copy style={styles.muted}>{t('mobile.holdNote')}</Copy>
      </>}
    </ScrollView>
    {companion.data && service && <View style={{ paddingHorizontal: 22, paddingVertical: 12, gap: 10 }}>
      {error && <Copy accessibilityRole="alert" testID="order-confirm-error" style={{ color: colors.danger }}>{t(error)}</Copy>}
      <Action testID="place-order" label={t('mobile.placeOrder') + ' · ' + coins(total)} disabled={busy} onPress={() => { void place(); }} />
    </View>}</>}
  </SafeAreaView>;
}
const stepper = { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' } as const;
