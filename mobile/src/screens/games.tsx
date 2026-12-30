import React, { useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Copy, Cover, Fade, Icon, Input, PageHeader, Segments, Status, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { useResource } from '../lib/use-resource';
import { localeLower } from '../lib/locale';
import { gamesByLetter } from '../lib/discovery';
import { toggleGameFavorite, useGameFavorites } from '../lib/game-favorites';
import type { DirectoryGame } from '../../../shared/contracts';

type Tab = 'FAVOURITE' | 'GAMES' | 'CHILLING';
/** Every game, as on the web's Services page (client/original/pages/CategoryServicesPage.tsx): three tabs, a search box and a lettered grid. */
export default function Games() {
  const { t, locale, user } = useApp();
  const { width } = useWindowDimensions();
  const games = useResource<DirectoryGame[]>('/api/games', { auth: Boolean(user) });
  const starred = useGameFavorites();
  const [tab, setTab] = useState<Tab>('GAMES');
  const [query, setQuery] = useState('');
  const rows = (games.data ?? []).filter(game => tab === 'FAVOURITE' ? starred.has(game.id) : (game.category === 'CHILLING') === (tab === 'CHILLING'));
  const groups = gamesByLetter(rows, query, value => localeLower(locale, value));
  // The web keeps a 28-point strip at the end edge for the A–Z index.
  const tile = Math.floor((Math.min(width, 520) - 16 - 28 - 20) / 3);
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offsets = React.useRef<Record<string, number>>({});
  return <SafeAreaView edges={['top']} style={styles.page}><PageHeader title={t('v4.services')} />
    <View style={{ paddingHorizontal: 16 }}><Segments value={tab} onChange={setTab} options={[['FAVOURITE', t('v4.tabFavorite')], ['GAMES', t('v4.tabGames')], ['CHILLING', t('v4.tabChilling')]]} /></View>
    <View style={{ flex: 1 }}><ScrollView ref={scroll} testID="games-screen" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 }}>
      <Input accessibilityLabel={t('v4.searchGames')} testID="games-search" placeholder={t('v4.searchGames')} value={query} onChangeText={setQuery} autoCorrect={false} style={{ minHeight: 44, fontSize: 15, paddingVertical: 8 }} />
      <Status loading={games.loading && !games.data} error={games.error && !games.data} retry={games.retry} />
      {games.data && !groups.length && <Copy testID="games-empty" style={{ paddingVertical: 48, fontSize: 16, fontWeight: '700', textAlign: 'center' }}>
        {query.trim() && tab === 'GAMES' ? t('v4.noResultsFor').replace('{0}', query.trim()) : t(tab === 'FAVOURITE' && !query.trim() ? 'v4.noFavorites' : 'v4.noResults')}</Copy>}
      {groups.map(group => <View key={group.letter} onLayout={event => { offsets.current[group.letter] = event.nativeEvent.layout.y; }}>
        <Copy style={{ paddingTop: 18, paddingBottom: 6, fontSize: 13, fontWeight: '600', color: colors.muted }}>{group.letter}</Copy>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{group.games.map(game => {
          const on = starred.has(game.id);
          return <Pressable key={game.id} accessibilityRole="button" accessibilityLabel={game.name} testID={'game-' + game.id} onPress={() => router.push({ pathname: '/game/[id]', params: { id: game.id } })}
            style={{ width: tile, height: Math.round(tile * 4 / 3), borderRadius: 14, overflow: 'hidden' }}>
            <Cover uri={game.imageUrl} style={{ width: '100%', height: '100%' }} /><Fade />
            <Copy numberOfLines={2} style={{ position: 'absolute', left: 10, right: 10, bottom: 10, fontSize: 13, fontWeight: '700', lineHeight: 15 }}>{game.name}</Copy>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={t('v4.tabFavorite') + ' · ' + game.name} testID={'game-star-' + game.id} onPress={() => toggleGameFavorite(game.id)}
              style={{ position: 'absolute', end: 0, top: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.3)' }}><Icon name={on ? 'star' : 'star-line'} size={18} color={on ? colors.gold : colors.text} /></View></Pressable>
          </Pressable>;
        })}</View></View>)}
    </ScrollView>
    {groups.length > 1 && <View style={{ position: 'absolute', end: 0, top: 0, bottom: 0, width: 28, justifyContent: 'center' }} pointerEvents="box-none">{groups.map(group =>
      <Pressable key={group.letter} accessibilityRole="button" accessibilityLabel={group.letter} testID={'games-letter-' + group.letter} hitSlop={{ left: 8, right: 4 }} onPress={() => scroll.current?.scrollTo({ y: offsets.current[group.letter] ?? 0, animated: true })} style={{ height: 17.5, alignItems: 'center', justifyContent: 'center' }}>
        <Copy style={{ fontSize: 10.5, fontWeight: '700', lineHeight: 12, color: colors.accent }}>{group.letter}</Copy></Pressable>)}</View>}
    </View></SafeAreaView>;
}
