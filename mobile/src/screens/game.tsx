import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Host, Slider } from '@expo/ui';
import { Action, BackButton, Copy, Cover, Icon, IconButton, ListRow, Row, Sheet, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { useResource } from '../lib/use-resource';
import { formatNumber } from '../lib/locale';
import { filterActive, filterFields, gameCompanions, noFilter, priceCeiling, type FilterField, type GameFilter } from '../lib/discovery';
import { GameCompanionRow } from './companion-rows';
import type { DirectoryGame, PublicCompanion } from '../../../shared/contracts';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

const labels: Record<FilterField, MobileMessageKey> = { rank: 'v4.rank', server: 'v4.server', role: 'v4.position', platform: 'v4.platform' };
/** One game, as in the v4 design: the cover, then the companions who play it; the filter key opens the Filters page. */
export default function Game({ gameId }: { gameId: string }) {
  const { t, locale, rtl, user } = useApp();
  const insets = useSafeAreaInsets();
  const auth = Boolean(user);
  const games = useResource<DirectoryGame[]>('/api/games', { auth });
  const companions = useResource<PublicCompanion[]>('/api/companions', { auth });
  const [filter, setFilter] = useState<GameFilter>(noFilter);
  const [draft, setDraft] = useState<GameFilter>(noFilter);
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState<FilterField>();
  const game = games.data?.find(item => item.id === gameId);
  const list = useMemo(() => gameCompanions(companions.data ?? [], gameId, filter), [companions.data, gameId, filter]);
  const filtered = filterActive(filter);
  const fields = filterFields.filter(field => game?.options?.[field]?.length);
  const retry = () => { games.retry(); companions.retry(); };
  const loading = !companions.data && companions.loading;
  const failed = companions.error && !companions.data;
  const chip = (label: string, on: boolean, onPress: () => void, testID: string) => <Pressable key={testID} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label} testID={testID} onPress={onPress}
    style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: on ? '#FFFFFF' : colors.card }}><Copy style={{ fontSize: 14, fontWeight: '600', color: on ? colors.bg : colors.muted }}>{label}</Copy></Pressable>;
  const label = (text: string, end?: React.ReactNode) => <Row style={{ justifyContent: 'space-between', paddingTop: 20, paddingBottom: 6 }}><Copy style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>{text}</Copy>{end}</Row>;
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
          {filtered && <Pressable accessibilityRole="button" testID="game-filter-clear" onPress={() => setFilter(noFilter)} style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}><Copy style={{ fontSize: 14, fontWeight: '700', color: colors.accent }}>{t('v4.resetFilters')}</Copy></Pressable>}</View>}
      renderItem={({ item }) => <GameCompanionRow companion={item} />} />
    <Modal visible={open} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
      <View testID="game-filter-page" style={[styles.page, { paddingTop: insets.top, direction: rtl ? 'rtl' : 'ltr' }]}>
        <Row style={{ height: 52, paddingHorizontal: 4, gap: 6 }}><IconButton name="arrow-left" flip label={t('mobile.back')} testID="filter-back" onPress={() => setOpen(false)} />
          <Copy accessibilityRole="header" numberOfLines={1} style={{ flex: 1, fontSize: 18, fontWeight: '700' }}>{t('v4.filters')}</Copy></Row>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
          {label(t('v4.sortBy'))}
          <Row style={{ gap: 8, flexWrap: 'wrap' }}>{chip(t('v4.sortOrders'), draft.sort === 'orders', () => setDraft({ ...draft, sort: draft.sort === 'orders' ? undefined : 'orders' }), 'filter-sort-orders')}{chip(t('v4.sortRating'), draft.sort === 'rating', () => setDraft({ ...draft, sort: draft.sort === 'rating' ? undefined : 'rating' }), 'filter-sort-rating')}</Row>
          {label(t('v4.status'))}
          <Row style={{ gap: 8, flexWrap: 'wrap' }}>{chip(t('v4.all'), !draft.onlineOnly, () => setDraft({ ...draft, onlineOnly: false }), 'filter-status-all')}{chip(t('v4.onlineOnly'), draft.onlineOnly, () => setDraft({ ...draft, onlineOnly: true }), 'filter-status-online')}</Row>
          {label(t('v4.priceRange'), <Copy style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>{'\u2066'}0 - {formatNumber(locale, draft.maxPrice)}{'\u2069'} {t('v4.coins')}</Copy>)}
          <Host style={{ height: 44 }}><Slider testID="filter-price" value={draft.maxPrice} min={0} max={priceCeiling} step={1} onValueChange={value => setDraft(current => ({ ...current, maxPrice: Math.round(value) }))} /></Host>
          {fields.length > 0 && label(game?.name ?? '')}
          {fields.map((field, index) => <View key={field}>{index > 0 && <View style={styles.divider} />}
            <Pressable accessibilityRole="button" accessibilityLabel={t(labels[field])} testID={'filter-field-' + field} onPress={() => setPicking(field)}>
              <Row style={{ minHeight: 58, gap: 12 }}><Copy style={{ flex: 1, fontWeight: '600' }}>{t(labels[field])}</Copy><Copy style={{ fontWeight: '600' }}>{draft.fields[field] || t('v4.all')}</Copy><Icon name="chevron-down" size={16} color={colors.muted} /></Row></Pressable></View>)}
        </ScrollView>
        <Row style={{ gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(16, insets.bottom), borderTopWidth: 1, borderTopColor: colors.line }}>
          <View style={{ flex: 1 }}><Action testID="filter-reset" secondary label={t('v4.resetAll')} onPress={() => setDraft(noFilter)} /></View>
          <View style={{ flex: 1 }}><Action testID="filter-apply" label={t('v4.applyFilters')} onPress={() => { setFilter(draft); setOpen(false); }} /></View></Row>
        <Sheet open={Boolean(picking)} title={picking ? t(labels[picking]) : undefined} onClose={() => setPicking(undefined)} testID="filter-field-sheet">
          {picking && ['', ...(game?.options?.[picking] ?? [])].map((option, index) => <ListRow key={option || 'all'} first={index === 0} chevron={false} label={option || t('v4.all')} testID={'filter-option-' + index}
            onPress={() => { setDraft({ ...draft, fields: { ...draft.fields, [picking]: option || undefined } }); setPicking(undefined); }} value={(draft.fields[picking] ?? '') === option ? <Icon name="check" color={colors.accent} /> : undefined} />)}
        </Sheet>
      </View>
    </Modal>
  </SafeAreaView>;
}
