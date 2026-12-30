import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Action, BackButton, Copy, Cover, Icon, IconButton, Row, Sheet, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { useResource } from '../lib/use-resource';
import { gameCompanions, type GameSort } from '../lib/discovery';
import { GameCompanionRow } from './companion-rows';
import type { DirectoryGame, PublicCompanion } from '../../../shared/contracts';

const plain = { sort: 'orders' as GameSort, onlineOnly: false };
/** One game, as on the web (client/original/pages/GameDetailPage.tsx): the cover, then the companions who play it; the filter key sorts and narrows the list. */
export default function Game({ gameId }: { gameId: string }) {
  const { t, user } = useApp();
  const auth = Boolean(user);
  const games = useResource<DirectoryGame[]>('/api/games', { auth });
  const companions = useResource<PublicCompanion[]>('/api/companions', { auth });
  const [filter, setFilter] = useState(plain);
  const [draft, setDraft] = useState(plain);
  const [open, setOpen] = useState(false);
  const game = games.data?.find(item => item.id === gameId);
  const list = useMemo(() => gameCompanions(companions.data ?? [], gameId, filter), [companions.data, gameId, filter]);
  const filtered = filter.onlineOnly || filter.sort !== 'orders';
  const retry = () => { games.retry(); companions.retry(); };
  const loading = !companions.data && companions.loading;
  const failed = companions.error && !companions.data;
  const chip = (label: string, on: boolean, onPress: () => void, testID: string) => <Pressable key={testID} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label} testID={testID} onPress={onPress}
    style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: on ? '#FFFFFF' : colors.sheetRow }}><Copy style={{ fontSize: 14, fontWeight: '600', color: on ? colors.bg : colors.muted }}>{label}</Copy></Pressable>;
  const label = (text: string) => <Copy style={{ paddingTop: 20, paddingBottom: 6, fontSize: 13, fontWeight: '600', color: colors.muted }}>{text}</Copy>;
  return <SafeAreaView edges={['top']} style={styles.page}>
    <Row style={{ height: 52, paddingHorizontal: 4, gap: 6 }}><BackButton />
      <Copy accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontSize: 18, fontWeight: '700' }}>{game?.name ?? ''}</Copy>
      <IconButton name="sliders" size={22} label={t('v4.filter')} testID="game-filter" color={filtered ? colors.accent : colors.text} onPress={() => { setDraft(filter); setOpen(true); }} /></Row>
    <FlatList testID="game-screen" data={list} keyExtractor={item => item.id} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }} ItemSeparatorComponent={() => <View style={styles.divider} />}
      refreshing={Boolean(companions.data && companions.loading)} onRefresh={retry}
      ListHeaderComponent={<Cover uri={game?.imageUrl} style={{ height: 230, width: '100%', borderRadius: 20, marginBottom: 6 }} />}
      ListEmptyComponent={failed ? <View style={{ alignItems: 'center', gap: 4, paddingVertical: 64 }}><Copy accessibilityRole="alert" style={{ fontSize: 14, fontWeight: '700', color: colors.muted, textAlign: 'center' }}>{t('v4.directoryError')}</Copy>
          <Pressable accessibilityRole="button" onPress={retry} style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 12, justifyContent: 'center' }}><Copy style={{ fontSize: 14, fontWeight: '700', color: colors.accent }}>{t('v4.retry')}</Copy></Pressable></View>
        : loading ? <Copy style={{ paddingVertical: 64, fontSize: 14, color: colors.muted, textAlign: 'center' }}>{t('v4.loadingCompanions')}</Copy>
        : <View testID="game-empty" style={{ alignItems: 'center', gap: 12, paddingVertical: 64 }}><Icon name="search" size={48} color={colors.muted} style={{ opacity: 0.2 }} />
          <Copy style={{ fontWeight: '700', color: colors.muted, textAlign: 'center' }}>{t(filtered ? 'v4.noCompanionsFiltered' : 'v4.noCompanionsGame')}</Copy>
          {filtered && <Pressable accessibilityRole="button" testID="game-filter-clear" onPress={() => setFilter(plain)} style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}><Copy style={{ fontSize: 14, fontWeight: '700', color: colors.accent }}>{t('v4.resetFilters')}</Copy></Pressable>}</View>}
      renderItem={({ item }) => <GameCompanionRow companion={item} />} />
    <Sheet open={open} title={t('v4.filters')} onClose={() => setOpen(false)} testID="game-filter-sheet">
      <View style={{ paddingHorizontal: 16 }}>
        {label(t('v4.sortBy'))}
        <Row style={{ gap: 8, flexWrap: 'wrap' }}>{chip(t('v4.sortOrders'), draft.sort === 'orders', () => setDraft({ ...draft, sort: 'orders' }), 'filter-sort-orders')}{chip(t('v4.sortRating'), draft.sort === 'rating', () => setDraft({ ...draft, sort: 'rating' }), 'filter-sort-rating')}</Row>
        {label(t('v4.status'))}
        <Row style={{ gap: 8, flexWrap: 'wrap' }}>{chip(t('v4.all'), !draft.onlineOnly, () => setDraft({ ...draft, onlineOnly: false }), 'filter-status-all')}{chip(t('v4.onlineOnly'), draft.onlineOnly, () => setDraft({ ...draft, onlineOnly: true }), 'filter-status-online')}</Row>
        <Row style={{ gap: 10, paddingTop: 24 }}>
          <View style={{ flex: 1 }}><Action testID="filter-reset" secondary label={t('v4.resetAll')} onPress={() => setDraft(plain)} /></View>
          <View style={{ flex: 1 }}><Action testID="filter-apply" label={t('v4.applyFilters')} onPress={() => { setFilter(draft); setOpen(false); }} /></View></Row>
      </View>
    </Sheet>
  </SafeAreaView>;
}
