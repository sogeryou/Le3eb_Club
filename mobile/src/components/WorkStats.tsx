import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { workCopy, workMetrics, workPeriods, workSummary, type PlayerWork, type WorkPeriod } from '../../../shared/playerWork';
import { useApp } from '../providers/app-provider';
import { formatNumber } from '../lib/locale';
import { Copy, Row, Segments, TextLink, colors, styles } from './ui';

export function WorkStats({ data }: { data: PlayerWork }) {
  const { locale } = useApp();
  const copy = workCopy[locale];
  const [period, setPeriod] = useState<WorkPeriod>('7');
  const { totals, max, points } = workSummary(data, period);
  const number = (n: number) => formatNumber(locale, n);
  return <View testID="work-stats" style={{ padding: 14, gap: 10, borderRadius: 16, backgroundColor: colors.card }}>
    <Copy style={styles.section}>{copy.title}</Copy>
    <Segments value={period} onChange={setPeriod} options={workPeriods.map(key => [key, copy[key]] as const)} />
    <Row style={{ flexWrap: 'wrap', rowGap: 10, columnGap: 0 }}>
      {workMetrics.map(key => <View key={key} style={{ width: '50%' }}>
        <Copy style={styles.muted}>{copy[key]}</Copy>
        <Copy style={{ fontSize: 20, fontWeight: '700' }}>{number(totals[key])}</Copy>
      </View>)}
    </Row>
    <View style={styles.divider} />
    <Copy style={styles.muted}>{copy.diamonds}</Copy>
    <Copy style={{ fontSize: 24, fontWeight: '800', color: colors.accent }}>{number(totals.diamonds)}</Copy>
    {max > 0 ? <>
      <Row style={{ height: 50, gap: 3, alignItems: 'flex-end' }}>
        {points.map(point => <View key={point.label} accessible accessibilityLabel={point.label + ' · ' + number(point.value)}
          style={{ flex: 1, height: Math.max(2, point.ratio * 50), maxWidth: 24, borderRadius: 4,
            backgroundColor: point.value ? colors.accent : colors.border }} />)}
      </Row>
      <Row style={{ justifyContent: 'space-between' }}>
        <Copy style={styles.muted}>{points[0].label}</Copy>
        {points.length > 1 && <Copy style={styles.muted}>{points[points.length - 1].label}</Copy>}
      </Row>
    </> : <Copy style={styles.muted}>{copy.none}</Copy>}
    <Copy style={[styles.muted, { fontSize: 12 }]}>{copy.note}</Copy>
    <Row style={{ flexWrap: 'wrap', justifyContent: 'space-between' }}>
      <TextLink testID="work-orders" label={copy.orders} onPress={() => router.push({ pathname: '/orders', params: { role: 'companion' } })} />
      <TextLink testID="work-wallet" label={copy.wallet} onPress={() => router.push({ pathname: '/wallet/history', params: { asset: 'diamonds' } })} />
    </Row>
  </View>;
}
