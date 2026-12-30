import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Copy, PageHeader, Row, Segments, SignInPrompt, Status, styles, colors } from '../../components/ui';
import { useApp } from '../../providers/app-provider';
import { useResource } from '../../lib/use-resource';
import { formatNumber, formatOrderTime } from '../../lib/locale';
import { filterTransactions, txLabelKey, type Asset, type TxFilter, type WalletTx } from '../../lib/wallet';

const filters = [['all', 'mobile.filterAll'], ['income', 'mobile.filterIncome'], ['expense', 'mobile.filterExpense']] as const;
export default function WalletHistory() {
  const params = useLocalSearchParams<{ asset?: string }>();
  const { t, locale, user } = useApp();
  const player = user?.role === 'PLAYER';
  const [asset, setAsset] = useState<Asset>(params.asset === 'diamonds' && player ? 'diamonds' : 'coins');
  const [filter, setFilter] = useState<TxFilter>('all');
  const history = useResource<WalletTx[]>('/api/wallet/transactions', { auth: true, enabled: Boolean(user) });
  const reload = history.retry;
  const first = React.useRef(true);
  useFocusEffect(useCallback(() => { if (first.current) first.current = false; else reload(); }, [reload]));
  const rows = useMemo(() => filterTransactions(history.data ?? [], asset, filter), [history.data, asset, filter]);
  const unit = t(asset === 'coins' ? 'mobile.walletCoins' : 'mobile.walletDiamonds');
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={t('mobile.history')} />
    {!user ? <SignInPrompt /> : <>
      <View style={{ paddingHorizontal: 22, gap: 4 }}>
        {player && <Segments value={asset} onChange={setAsset} options={[['coins', t('mobile.walletCoins')], ['diamonds', t('mobile.walletDiamonds')]]} />}
        <Row accessibilityRole="radiogroup" style={{ gap: 20 }}>{filters.map(([key, label]) => <Pressable key={key} accessibilityRole="radio" accessibilityState={{ selected: filter === key }}
          accessibilityLabel={t(label)} testID={'filter-' + key} onPress={() => setFilter(key)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <Copy style={{ fontSize: 14, fontWeight: '600', color: filter === key ? colors.accent : colors.muted }}>{t(label)}</Copy></Pressable>)}</Row>
      </View>
      <FlatList testID="wallet-history-screen" data={rows} keyExtractor={item => item.id} contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 32 }}
        ItemSeparatorComponent={() => <View style={styles.divider} />} refreshing={Boolean(history.data) && history.loading} onRefresh={history.retry}
        ListEmptyComponent={<Status loading={history.loading && !history.data} error={history.error && !history.data} retry={history.retry} empty={Boolean(history.data)} emptyKey="mobile.emptyTransactions" />}
        renderItem={({ item }) => <Row testID={'tx-' + item.id} style={{ gap: 12, paddingVertical: 13 }}>
          <View style={{ flex: 1, gap: 3 }}>
            <Copy style={{ fontWeight: '600' }}>{t(txLabelKey(item))}</Copy>
            {item.remainingDebtAfter !== undefined && item.type !== 'RECHARGE' && <Copy style={{ fontSize: 13, color: colors.gold }}>{t('mobile.debtLeft')} {formatNumber(locale, item.remainingDebtAfter)}</Copy>}
            {item.type === 'ADMIN_ADJUST' && <Copy style={styles.muted}>{item.description.replace(/^\[后台调账\]\s*/, '')}</Copy>}
            <Copy style={[styles.muted, { writingDirection: 'ltr' }]}>{formatOrderTime(item.timestamp)}</Copy>
          </View>
          <Copy accessibilityLabel={(item.amount > 0 ? '+' : '') + formatNumber(locale, item.amount) + ' ' + unit}
            style={{ fontWeight: '700', color: item.amount > 0 ? colors.accent : colors.text, writingDirection: 'ltr' }}>{item.amount > 0 ? '+' : ''}{formatNumber(locale, item.amount)}</Copy>
        </Row>} />
    </>}
  </SafeAreaView>;
}
