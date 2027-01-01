import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { BrandLogo, Copy, Cover, Fade, Icon, Row, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { useResource } from '../lib/use-resource';
import { formatNumber } from '../lib/locale';
import { newSeed, orderHomeCompanions } from '../lib/discovery';
import { Banners } from './banners';
import { CompanionRow } from './companion-rows';
import type { DirectoryGame, PublicCompanion } from '../../../shared/contracts';

const openGame = (id: string) => router.push({ pathname: '/game/[id]', params: { id } });
/** Home, as on the web (client/original/pages/HomeFeedPage.tsx): logo and search, banners, popular games, companions who are online. */
export default function Home() {
  const { t, locale, user } = useApp();
  // Signed in, the server lists the user's own region; these are the companions they can order from.
  const auth = Boolean(user);
  const games = useResource<DirectoryGame[]>('/api/games', { auth });
  const companions = useResource<PublicCompanion[]>('/api/companions', { auth });
  const [seed, setSeed] = useState(newSeed);
  const list = useMemo(() => orderHomeCompanions(companions.data ?? [], seed, user?.id), [companions.data, seed, user?.id]);
  const retry = () => { setSeed(newSeed()); games.retry(); companions.retry(); };
  const initialLoading = (!games.data && games.loading) || (!companions.data && companions.loading);
  const failed = (games.error && !games.data) || (companions.error && !companions.data);
  return <SafeAreaView edges={['top']} style={styles.page}>
    <Row style={{ height: 60, paddingHorizontal: 16, justifyContent: 'space-between' }}>
      <BrandLogo />
      <Pressable accessibilityRole="button" accessibilityLabel={t('v4.search')} testID="home-search" onPress={() => router.push('/search')} style={{ height: 44, justifyContent: 'center' }}>
        <Row style={{ height: 40, borderRadius: 20, paddingHorizontal: 15, gap: 6, backgroundColor: colors.card }}><Icon name="search" size={18} color={colors.muted} /><Copy style={{ fontSize: 14, fontWeight: '600', color: colors.muted }}>{t('v4.search')}</Copy></Row>
      </Pressable>
    </Row>
    <FlatList testID="home-screen" data={initialLoading ? [] : list} keyExtractor={item => item.id}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24 }} ItemSeparatorComponent={() => <View style={styles.divider} />}
      refreshing={Boolean((games.data || companions.data) && (games.loading || companions.loading))} onRefresh={retry}
      ListHeaderComponent={<View style={{ gap: 20 }}>
        {initialLoading ? <Copy style={{ color: colors.muted, paddingTop: 16 }}>{t('v4.loadingCompanions')}</Copy>
          : failed ? <Row style={{ paddingTop: 16, gap: 4, flexWrap: 'wrap' }}><Copy accessibilityRole="alert" style={{ color: colors.muted }}>{t('v4.directoryError')}</Copy>
            <Pressable accessibilityRole="button" testID="home-retry" onPress={retry} style={{ minHeight: 44, minWidth: 44, paddingHorizontal: 8, justifyContent: 'center' }}><Copy style={{ color: colors.accent, textDecorationLine: 'underline' }}>{t('v4.retry')}</Copy></Pressable></Row> : null}
        <Banners />
        {Boolean(games.data?.length) && <View style={{ gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}><Copy accessibilityRole="header" style={styles.section}>{t('v4.trending')}</Copy>
            <Pressable accessibilityRole="button" testID="home-view-all" onPress={() => router.push('/games')} style={{ minHeight: 44, minWidth: 44, paddingStart: 8, justifyContent: 'center' }}><Copy style={{ fontSize: 14, fontWeight: '600', color: colors.accent }}>{t('v4.viewAll')}</Copy></Pressable></Row>
          <FlatList horizontal showsHorizontalScrollIndicator={false} data={(games.data ?? []).slice(0, 8)} keyExtractor={item => item.id} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 16 }}
            renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={item.name} testID={'game-' + item.id} onPress={() => openGame(item.id)} style={{ width: 150, height: 150, borderRadius: 14, overflow: 'hidden' }}>
              <Cover uri={item.imageUrl} style={{ width: 150, height: 150 }} /><Fade />
              <View style={{ position: 'absolute', left: 10, right: 10, bottom: 10 }}><Copy numberOfLines={2} style={{ fontWeight: '700', lineHeight: 19 }}>{item.name}</Copy>
                <Copy style={{ marginTop: 2, fontSize: 11.5, fontWeight: '600' }}>{item.onlineCompanions ? formatNumber(locale, item.onlineCompanions) : '—'} {t('mobile.online')}</Copy></View></Pressable>}
            ListFooterComponent={<Pressable accessibilityRole="button" accessibilityLabel={t('v4.viewAll')} onPress={() => router.push('/games')} style={{ width: 100, height: 150, borderRadius: 14, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card }}>
              <Copy style={{ fontSize: 14, fontWeight: '700', color: colors.accent, textAlign: 'center' }}>{t('v4.viewAll')}</Copy></Pressable>} />
        </View>}
        {list.length > 0 && !initialLoading && <Copy accessibilityRole="header" style={[styles.section, { paddingBottom: 4 }]}>{t('v4.available')}</Copy>}
      </View>}
      renderItem={({ item }) => <CompanionRow companion={item} />} />
  </SafeAreaView>;
}
