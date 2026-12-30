import React, { useState } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { onlineCopy, sortedDirectory, type DirectorySort } from '../../../shared/onlineDirectory';
import { Segments, CompanionCard, Copy, Header, Row, Status, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { useResource } from '../lib/use-resource';
import { assetUrl } from '../lib/runtime';
import { formatNumber, localeLower } from '../lib/locale';
import type { DirectoryGame, PublicCompanion } from '../../../shared/contracts';

import { Banners } from './banners';
export default function Discovery({ explore = false, gameId }: { explore?: boolean; gameId?: string }) {
  const { t, locale, rtl, user } = useApp();
  // Signed in, the server lists the user's own region; these are the companions they can order from.
  const auth = Boolean(user);
  const games = useResource<DirectoryGame[]>('/api/games', { auth });
  const home = !explore && !gameId;
  const companions = useResource<PublicCompanion[]>(home ? '/api/companions?available=true' : '/api/companions', { auth });
  const [sort, setSort] = useState<DirectorySort>('default');
  const copy = onlineCopy[locale];
  const rankings = useResource<{ companionId: string }[]>('/api/companions/rankings?limit=6', { auth });
  const [filter, setFilter] = useState<string>();
  const [search, setSearch] = useState('');
  const selectedGame = games.data?.find(game => game.id === gameId);
  const query = localeLower(locale, search.trim());
  const list = sortedDirectory((companions.data ?? []).filter(companion =>
    (!home || (companion.availability === 'ONLINE' && (!user || companion.userId !== user.id))) &&
    (!(gameId ?? filter) || companion.gameId === (gameId ?? filter)) &&
    (!query || localeLower(locale, companion.displayName + ' ' + companion.gameName).includes(query))), sort, item => item.completedOrderCount);
  const recommended = (rankings.data ?? []).flatMap(rank => {
    const companion = list.find(candidate => candidate.id === rank.companionId);
    return companion ? [companion] : [];
  });
  const retry = () => { games.retry(); companions.retry(); rankings.retry(); };
  const initialLoading = (!games.data && games.loading) || (!companions.data && companions.loading);
  return <SafeAreaView edges={['top']} style={styles.page}>
    <Header back={Boolean(gameId)} />
    <FlatList testID={gameId ? 'game-screen' : 'home-screen'} data={initialLoading ? [] : list} keyExtractor={item => item.id}
      contentContainerStyle={styles.content} ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
      refreshing={Boolean((games.data || companions.data) && (games.loading || companions.loading))} onRefresh={retry}
      keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic"
      ListHeaderComponent={<View style={{ gap: 22, marginBottom: 0 }}>
        <View style={{ gap: 10 }}><Copy style={{ color: colors.accent, fontSize: 11, letterSpacing: 2 }}>{gameId ? selectedGame?.name ?? '' : t('mobile.eyebrow')}</Copy><Copy style={styles.title}>{gameId ? selectedGame?.name ?? t('mobile.explore') : explore ? t('mobile.explore') : t('mobile.greeting')}</Copy></View>
        {gameId && selectedGame && <Image source={assetUrl(selectedGame.imageUrl)} contentFit="cover" style={{ height: 160, width: '100%', borderRadius: 20 }} />}
        {!gameId && !explore && <Banners />}
        <TextInput accessibilityLabel={t('home.search')} testID="discovery-search" placeholder={t('home.search')} placeholderTextColor={colors.muted} value={search} onChangeText={setSearch} style={[styles.input, { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' }]} />
        {!gameId && <FlatList horizontal showsHorizontalScrollIndicator={false} data={[{ id: '', name: t('mobile.all') }, ...(games.data ?? [])]} keyExtractor={item => item.id} contentContainerStyle={{ gap: 8 }} renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: (filter ?? '') === item.id }} onPress={() => setFilter(item.id || undefined)} style={{ paddingHorizontal: 15, paddingVertical: 11, borderRadius: 24, backgroundColor: (filter ?? '') === item.id ? colors.brand : colors.card }}><Copy style={{ color: (filter ?? '') === item.id ? colors.onBrand : colors.muted, fontSize: 12 }}>{item.name}</Copy></Pressable>} />}
        {!gameId && !explore && <>
          <Copy style={styles.section}>{t('home.trendingRealms')}</Copy>
          <FlatList horizontal showsHorizontalScrollIndicator={false} data={games.data ?? []} contentContainerStyle={{ gap: 12 }} keyExtractor={item => item.id} renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={item.name} testID={'game-' + item.id} onPress={() => router.push({ pathname: '/game/[id]', params: { id: item.id } })} style={{ width: 145, gap: 8 }}><Image source={assetUrl(item.imageUrl)} contentFit="cover" style={{ width: 145, height: 100, borderRadius: 15, backgroundColor: colors.card }} /><Copy style={{ fontSize: 13, fontWeight: '700' }}>{item.name}</Copy><Copy style={{ fontSize: 11, color: colors.muted }}>● {formatNumber(locale, item.onlineCompanions)} {t('mobile.online')}</Copy></Pressable>} />
          <Copy style={styles.section}>{t('home.legendEPals')}</Copy>
          <Status loading={rankings.loading && !rankings.data} error={rankings.error} retry={rankings.retry} empty={!rankings.loading && !recommended.length} />
          {recommended.length > 0 && <FlatList horizontal showsHorizontalScrollIndicator={false} data={recommended} keyExtractor={item => item.id} contentContainerStyle={{ gap: 12 }} renderItem={({ item }) => <CompanionCard companion={item} compact />} />}
        </>}
        <Row style={{ justifyContent: 'space-between' }}><Copy style={styles.section}>{home ? copy.title : t('home.moreEPals')}</Copy><Copy style={{ color: colors.muted }}>{formatNumber(locale, list.length)}</Copy></Row>
        {home && <Segments<DirectorySort> value={sort} onChange={setSort}
          options={['default', 'rating', 'orders'].map(key => [key as DirectorySort, copy[key as DirectorySort]] as const)} />}
        <Status loading={initialLoading} error={games.error || companions.error} retry={retry} />
      </View>}
      ListEmptyComponent={!initialLoading && !companions.error ? home ? <View style={{ gap: 8 }}>
        <Copy style={styles.muted}>{copy.empty}</Copy>
        <Pressable accessibilityRole="button" style={{ paddingVertical: 14 }} onPress={() => {
          if (filter || search) { setFilter(undefined); setSearch(''); } else retry();
        }}><Copy style={{ color: colors.accent }}>{filter || search ? copy.reset : copy.retry}</Copy></Pressable>
      </View> : <Status empty /> : undefined}
      renderItem={({ item }) => <CompanionCard companion={item} />} />
  </SafeAreaView>;
}
