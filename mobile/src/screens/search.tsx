import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Avatar, BackButton, Copy, Icon, Row, fontFor, styles, colors } from '../components/ui';
import { useApp } from '../providers/app-provider';
import { useResource } from '../lib/use-resource';
import { localeLower } from '../lib/locale';
import { searchCompanions } from '../lib/discovery';
import type { PublicCompanion } from '../../../shared/contracts';

/** Search, as on the web (client/original/modals/FullSearchModal.tsx): find a companion by ID or name among those listed. */
export default function Search() {
  const { t, locale, rtl, user } = useApp();
  const companions = useResource<PublicCompanion[]>('/api/companions', { auth: Boolean(user) });
  const [query, setQuery] = useState('');
  const results = useMemo(() => searchCompanions(companions.data ?? [], query, value => localeLower(locale, value)), [companions.data, query, locale]);
  const asked = query.trim().length > 0;
  return <SafeAreaView edges={['top']} style={styles.page}>
    <Row style={{ height: 52, paddingHorizontal: 4, gap: 6 }}><BackButton />
      <View style={{ flex: 1, marginEnd: 8, justifyContent: 'center' }}>
        <TextInput autoFocus accessibilityLabel={t('v4.searchPlaceholder')} testID="discovery-search" placeholder={t('v4.searchPlaceholder')} placeholderTextColor={colors.faint} value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} returnKeyType="search"
          style={[{ height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, paddingStart: 44, paddingEnd: 20, fontSize: 15, color: colors.text, textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' }, fontFor(locale)]} />
        <Icon name="search" size={16} color={colors.faint} style={{ position: 'absolute', start: 16 }} />
      </View></Row>
    {!asked ? <View testID="search-empty" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 24 }}>
      <View style={{ width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }}><Icon name="search" size={40} color={colors.faint} /></View>
      <View style={{ gap: 4, alignItems: 'center' }}><Copy style={{ fontWeight: '700', color: colors.muted, textAlign: 'center' }}>{t('v4.searchTitle')}</Copy><Copy style={{ fontSize: 12, color: colors.muted, textAlign: 'center' }}>{t('v4.searchHint')}</Copy></View>
    </View> : <FlatList testID="search-results" data={results} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 24, paddingVertical: 24, gap: 16 }}
      ListHeaderComponent={results.length ? <Copy style={{ fontSize: 10, fontWeight: '700', color: colors.muted, paddingBottom: 8 }}>{t('v4.searchResults')}</Copy> : undefined}
      ListEmptyComponent={<Copy testID="search-none" style={{ paddingVertical: 80, fontWeight: '700', color: colors.muted, textAlign: 'center' }}>{t('v4.noResultsFor').replace('{0}', query.trim())}</Copy>}
      renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={item.displayName} testID={'companion-' + item.id} onPress={() => router.push({ pathname: '/companion/[id]', params: { id: item.id } })}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 8, borderRadius: 12, backgroundColor: pressed ? colors.card : 'transparent' })}>
        <Avatar uri={item.avatarUrl} size={56} style={{ borderWidth: 1, borderColor: colors.line }} />
        <View style={{ flex: 1 }}><Copy numberOfLines={1} style={{ fontWeight: '700' }}>{item.displayName}</Copy>
          <Row style={{ gap: 8, marginTop: 2 }}><Copy numberOfLines={1} style={{ flexShrink: 1, fontSize: 10, color: colors.muted, fontFamily: 'Courier', writingDirection: 'ltr' }}>{t('v4.id')} {(item.userId ?? item.id).slice(0, 8)}</Copy><Copy style={{ fontSize: 10, color: colors.muted }}>•</Copy><Copy numberOfLines={1} style={{ flexShrink: 1, fontSize: 10, fontWeight: '700', color: colors.accent }}>{item.gameName}</Copy></Row></View>
        <Icon name="chevron-right" size={20} color={colors.faint} flip />
      </Pressable>} />}
  </SafeAreaView>;
}
